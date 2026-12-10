begin;
set local lock_timeout = '5s';

-- Only the reviewed restore RPCs set the scoped override. The new captain is validated before reaching this guard.
create or replace function naturecare_private.marketer_order_transition() returns trigger
language plpgsql security definer set search_path='' as $$
declare wh uuid; need record; held bigint; available bigint;
  override text := coalesce(current_setting('naturecare.order_override', true), '');
  moving boolean; reassigning boolean; restoring boolean; handing boolean;
begin
 if old.order_source<>'marketer_app' then return new; end if;
 moving := override = 'member:' || old.id::text;
 reassigning := override = 'reassign:' || old.id::text;
 restoring := override = 'restore:' || old.id::text;
 handing := override = 'handoff:' || old.id::text;
 if old.fulfillment_warehouse_id is not null and new.fulfillment_warehouse_id is distinct from old.fulfillment_warehouse_id
  and not ((reassigning or restoring) and new.fulfillment_warehouse_id is null) then raise exception 'مصدر المخزون التاريخي محفوظ'; end if;
 if old.status in ('delivered','cancelled','returned') and new.status is distinct from old.status
  and not (old.status='delivered' and new.status='returned')
  and not (restoring and old.status='cancelled' and new.status in ('new','assigned')) then raise exception 'الطلب مغلق؛ استخدم مسار تسوية معتمد'; end if;
 if row(new.order_source,new.province_id,new.area_id,new.governorate,new.delivery_fee)
 is distinct from row(old.order_source,old.province_id,old.area_id,old.governorate,old.delivery_fee)
 or (not moving and row(new.membership_id,new.marketer_id) is distinct from row(old.membership_id,old.marketer_id)) then
  raise exception 'بيانات الطلب المالية والتغطية محفوظة؛ استخدم مسار تعديل متوافق'; end if;
 if new.status='returned' and old.status<>'returned' and old.status<>'delivered' then raise exception 'يمكن إرجاع الطلبات المُسلَّمة فقط'; end if;
 if exists(select 1 from public.stock_reservations where order_id=old.id) and (new.captain_id is distinct from old.captain_id or new.status='assigned' and old.status<>'assigned')
  and not (handing and new.status is not distinct from old.status and new.captain_id is not null
   and exists(select 1 from public.captains c where c.id=new.captain_id and c.active and c.warehouse_id=old.fulfillment_warehouse_id)) then
  raise exception 'لا يمكن نقل طلب بعد حجز مخزونه'; end if;
 if new.captain_id is distinct from old.captain_id and new.captain_id is not null and not reassigning and not restoring and not handing and not exists(select 1 from public.delivery_areas a
  join public.captains c on c.id=a.captain_id and c.active join public.warehouses w on w.id=c.warehouse_id where a.id=old.area_id and c.id=new.captain_id) then
  raise exception 'الكابتن لا يطابق تغطية المنطقة الحالية'; end if;
 if new.status='in_delivery' and not exists(select 1 from public.stock_reservations where order_id=old.id) then
  select c.warehouse_id into wh from public.captains c where c.id=new.captain_id and c.active for share;
  if wh is null then raise exception 'اربط كابتنًا فعالًا بمستودع أولًا'; end if;
  perform public.lock_stock(array[wh],array(select product_id from public.order_items where order_id=old.id));
  for need in select product_id,sum(qty)::integer qty from public.order_items where order_id=old.id group by product_id order by product_id loop
   select coalesce(sum(qty),0) into held from public.stock_reservations where warehouse_id=wh and product_id=need.product_id;
   select qty into available from public.stock where warehouse_id=wh and product_id=need.product_id;
   if coalesce(available,0)-held<need.qty then raise exception 'الكمية المتاحة غير كافية لحجز الطلب'; end if;
   insert into public.stock_reservations(order_id,warehouse_id,product_id,qty) values(old.id,wh,need.product_id,need.qty);
  end loop;
  new.fulfillment_warehouse_id:=wh;
 elsif new.status='delivered' and old.status<>'delivered' then
  wh:=old.fulfillment_warehouse_id;
  if wh is null or not exists(select 1 from public.stock_reservations where order_id=old.id) then raise exception 'انقل الطلب إلى قيد التوصيل لحجز مخزونه أولًا'; end if;
  perform public.lock_stock(array[wh],array(select product_id from public.stock_reservations where order_id=old.id));
  for need in delete from public.stock_reservations where order_id=old.id returning product_id,qty loop
   update public.stock set qty=qty-need.qty where warehouse_id=wh and product_id=need.product_id;
   if not found then raise exception 'سجل المخزون المحجوز غير موجود'; end if;
   insert into public.stock_movements(warehouse_id,product_id,qty,kind,order_id,note) values(wh,need.product_id,-need.qty,'sale',old.id,'تحويل الحجز إلى تسليم');
  end loop;
 elsif new.status='cancelled' and old.status<>'cancelled' then
  perform public.lock_stock(array[old.fulfillment_warehouse_id],array(select product_id from public.stock_reservations where order_id=old.id));
  delete from public.stock_reservations where order_id=old.id;
 end if;
 return new;
end $$;

create function naturecare_private.order_restore_block(o public.orders) returns text
language sql stable set search_path = '' as $$
  select case
    when o.status <> 'cancelled' then 'يمكن استرجاع الطلبات الملغية فقط'
    when o.order_source = 'personal_wallet' then 'أُعيد المبلغ إلى رصيد صاحبة الطلب الشخصي. يمكنها إنشاء طلب جديد'
    when o.order_source = 'captain_sale' then 'أُغلق البيع الخاص. يمكن للكابتن إنشاء بيع جديد'
    when o.fulfillment_type = 'shipping' and o.shipping_stage = 'reassigned' then 'حُوّلت الشحنة إلى طلب آخر'
  end
$$;

create function naturecare_private.restore_cancelled_order(p_order uuid, p_captain uuid, p_note text, p_reassign boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  c public.captains;
  n text := nullif(regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g'), '');
  blocked text;
  next_status text;
  event_note text;
  old_captain_name text;
begin
  if p_reassign and not public.is_admin() then raise exception 'يلزم إذن تعديل الطلبات'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found or not (public.is_admin() or coalesce(o.captain_id = public.my_captain_id(), false)) then
    raise exception 'غير مسموح';
  end if;
  blocked := naturecare_private.order_restore_block(o);
  if blocked is not null then raise exception '%', blocked; end if;
  if p_reassign then
    if o.fulfillment_type <> 'delivery' then raise exception 'تُحوّل الشحنات من مسار الشحن'; end if;
    if n is null or length(n) not between 3 and 300 then raise exception 'اكتب سبب إعادة الإسناد (3 إلى 300 حرف)'; end if;
    if p_captain is not distinct from o.captain_id then raise exception 'اختر كابتناً آخر أو استرجع الطلب إلى كابتنه الحالي'; end if;
    select * into c from public.captains where id = p_captain and active and warehouse_id is not null for share;
    if not found then raise exception 'اختر كابتناً فعالاً مرتبطاً بمستودع'; end if;
    select name into old_captain_name from public.captains where id = o.captain_id;
    event_note := 'استرجاع من الإلغاء وإعادة إسناد' || coalesce(' من ' || old_captain_name, '') || ' إلى ' || c.name;
  else
    if length(coalesce(n, '')) > 500 then raise exception 'الملاحظة أطول من 500 حرف'; end if;
    c.id := o.captain_id;
    event_note := 'استرجاع من الإلغاء';
  end if;
  next_status := case when c.id is null then 'new' else 'assigned' end;

  perform set_config('naturecare.order_override', 'restore:' || o.id, true);
  update public.orders set status = next_status, captain_id = c.id, captain_note = null, restored_at = now(),
    fulfillment_warehouse_id = null, assignment_reason = case when p_reassign then n else o.assignment_reason end
  where id = o.id;
  perform set_config('naturecare.order_override', '', true);
  insert into public.order_events(order_id, status, note)
  values (o.id, next_status, event_note || coalesce(' — ' || n, ''));
  insert into public.commerce_audit_log(actor_id, entity_kind, entity_id, action, before_data, after_data)
  values (public.current_business_auth_id(), 'order_captain', o.id::text, 'UPDATE',
    jsonb_build_object('captain_id', o.captain_id, 'status', o.status, 'cancelled_by', o.cancelled_by),
    jsonb_build_object('captain_id', c.id, 'status', next_status, 'reason', n));
end $$;

create or replace function public.restore_order(p_order uuid, p_note text default null)
returns void language sql security definer set search_path = '' as $$
  select naturecare_private.restore_cancelled_order(p_order, null, p_note, false)
$$;

create function public.admin_restore_reassign_order(p_order uuid, p_captain uuid, p_reason text)
returns void language sql security definer set search_path = '' as $$
  select naturecare_private.restore_cancelled_order(p_order, p_captain, p_reason, true)
$$;
revoke all on function naturecare_private.order_restore_block(public.orders),
  naturecare_private.restore_cancelled_order(uuid, uuid, text, boolean),
  public.admin_restore_reassign_order(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_restore_reassign_order(uuid, uuid, text) to authenticated;
insert into naturecare_private.console_rpc_access(rpc, section, write_required)
values ('admin_restore_reassign_order', 'orders', true);

-- Saved order recipients and their shares, including people with a zero share.
create function naturecare_private.order_share_participants(p_order uuid)
returns table(user_id uuid, role text, amount numeric)
language sql stable security definer set search_path = '' as $$
  select share.user_id, share.role, sum(share.unit_amount * (i.qty - i.wallet_returned_qty))
  from public.order_items i
  join public.order_price_snapshots s on s.item_id = i.id
  left join public.marketer_memberships m on m.id = s.membership_id
  cross join lateral (values
    (m.auth_user_id, 'marketer', s.marketer_profit),
    (s.supervisor_auth_id, 'supervisor', s.marketer_price - s.admin_price),
    (s.manager_auth_id, 'manager', s.manager_share),
    (s.deputy_auth_id, 'deputy', s.deputy_share)
  ) share(user_id, role, unit_amount)
  where i.order_id = p_order and share.user_id is not null
  group by share.user_id, share.role
$$;

create or replace function naturecare_private.order_shares(p_order uuid)
returns table(user_id uuid, role text, amount numeric)
language sql stable security definer set search_path = '' as $$
  select * from naturecare_private.order_share_participants(p_order) s where round(s.amount, 2) <> 0
$$;

create table naturecare_private.order_profit_balances (
  order_id uuid not null references public.orders(id) on delete cascade,
  user_id uuid not null,
  balance_before numeric not null,
  balance_after numeric not null,
  primary key (order_id, user_id)
);
alter table naturecare_private.order_profit_balances enable row level security;
revoke all on naturecare_private.order_profit_balances from public, anon, authenticated;

-- The existing ledger lock serializes payout and other balance changes for each recipient.
-- Record one before/after pair per person even when she receives multiple shares or a zero share.
create function naturecare_private.credit_order_profit(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  recipient record;
  share record;
  before_amount numeric;
  had_profit boolean;
begin
  for recipient in
    select s.user_id, jsonb_agg(jsonb_build_object('role', s.role, 'amount', s.amount) order by s.role) shares
    from naturecare_private.order_share_participants(p_order) s
    group by s.user_id order by s.user_id
  loop
    perform pg_advisory_xact_lock(61372, hashtext(recipient.user_id::text));
    select exists (select 1 from naturecare_private.ledger_entries e
      where e.order_id = p_order and e.user_id = recipient.user_id and e.kind = 'order_profit') into had_profit;
    before_amount := naturecare_private.ledger_balance(recipient.user_id);
    for share in select * from jsonb_to_recordset(recipient.shares) as s(role text, amount numeric) loop
      perform naturecare_private.ledger_add(recipient.user_id, share.role, 'order_profit', share.amount, p_order, null,
        p_reason, null, 'deliver:' || p_order || ':' || share.role || ':' || recipient.user_id);
    end loop;
    if not had_profit then
      insert into naturecare_private.order_profit_balances(order_id, user_id, balance_before, balance_after)
      values (p_order, recipient.user_id, before_amount, naturecare_private.ledger_balance(recipient.user_id))
      on conflict do nothing;
    end if;
  end loop;
end $$;

create or replace function naturecare_private.order_earnings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.order_source <> 'marketer_app' or new.status is not distinct from old.status then return new; end if;
  if new.status = 'delivered' and new.fulfillment_type <> 'shipping' then
    perform naturecare_private.credit_order_profit(new.id, 'تسليم طلب رقم ' || new.order_no);
  elsif new.status = 'returned' and old.status = 'delivered' then
    for r in select e.user_id, e.role, sum(e.amount) amount from naturecare_private.ledger_entries e
      where e.order_id = new.id and e.kind in ('order_profit', 'order_return') group by e.user_id, e.role order by e.user_id, e.role loop
      perform naturecare_private.ledger_add(r.user_id, r.role, 'order_return', -r.amount, new.id, null,
        'مرتجع طلب رقم ' || new.order_no, null, 'return:' || new.id || ':' || r.role || ':' || r.user_id);
    end loop;
  end if;
  return new;
end $$;

create or replace function naturecare_private.shipping_settled_earnings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.credit_order_profit(new.id, 'تسليم طلب الشحن رقم ' || new.order_no);
  return new;
end $$;

create index ledger_entries_user_sequence on naturecare_private.ledger_entries(user_id, id);

create function naturecare_private.admin_order_profit_rows(o public.orders, p_allow_balances boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  with planned as (
    select * from naturecare_private.order_share_participants(o.id) where o.order_source = 'marketer_app'
    union all
    select (s ->> 'user_id')::uuid, s ->> 'role', sum((s ->> 'amount')::numeric * i.qty)
    from public.order_items i join naturecare_private.personal_order_lines l on l.item_id = i.id
      cross join lateral jsonb_array_elements(l.shares) s
    where i.order_id = o.id and o.order_source = 'personal_wallet' group by 1, 2
  ), credited as (
    select e.user_id, e.role, sum(e.amount) amount, min(e.id) first_id, max(e.id) last_id
    from naturecare_private.ledger_entries e where e.order_id = o.id and e.kind = 'order_profit'
    group by e.user_id, e.role
  ), bounds as (
    select c.user_id, min(c.first_id) first_id, max(c.last_id) last_id from credited c group by c.user_id
  ), people as (
    select coalesce(p.user_id, c.user_id) user_id, coalesce(p.role, c.role) role,
      coalesce(c.amount, round(p.amount, 2)) amount
    from planned p full join credited c on c.user_id = p.user_id and c.role = p.role
  ), history as (
    -- The prior journal uses the same per-person advisory lock before allocating its identity.
    select b.user_id, coalesce(sum(e.amount) filter (where e.id < b.first_id), 0) balance_before,
      coalesce(sum(e.amount), 0) balance_after
    from bounds b left join naturecare_private.ledger_entries e on e.user_id = b.user_id and e.id <= b.last_id
    where p_allow_balances and not exists (
      select 1 from naturecare_private.order_profit_balances s where s.order_id = o.id and s.user_id = b.user_id
    ) group by b.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('role', p.role, 'name',
    coalesce(case when p.role = 'marketer' then (select m.name from public.marketer_memberships m
      where m.id = o.membership_id and m.auth_user_id = p.user_id) end, naturecare_private.person_name(p.user_id)),
    'profit', p.amount, 'balance_before', coalesce(s.balance_before, h.balance_before),
    'balance_after', coalesce(s.balance_after, h.balance_after))
    order by array_position(array['marketer', 'supervisor', 'deputy_supervisor', 'manager', 'deputy'], p.role), p.user_id), '[]')
  from people p
  left join naturecare_private.order_profit_balances s on p_allow_balances and s.order_id = o.id and s.user_id = p.user_id
  left join history h on h.user_id = p.user_id
$$;

create or replace function naturecare_private.order_row(o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.order_row_before_duplicates(o) || jsonb_build_object(
    'duplicates', naturecare_private.order_duplicate_json(o.id, true), 'trusted_customer', c.n >= 2, 'delivered_count', c.n,
    'fulfillment_type', o.fulfillment_type, 'marketer_profit', money.profit,
    'company_amount', case when o.order_source = 'captain_sale' then coalesce(
      (select sum(i.qty * s.admin_price) from public.order_items i
        join naturecare_private.captain_sale_lines s on s.item_id = i.id where i.order_id = o.id), o.items_total)
      else o.items_total - o.discount - coalesce(money.profit, 0) end,
    'restore_block', naturecare_private.order_restore_block(o),
    'can_restore_reassign', o.status = 'cancelled' and o.fulfillment_type = 'delivery' and naturecare_private.order_restore_block(o) is null
  ) || case when legacy.name is not null then jsonb_build_object('marketer', legacy.name) else '{}'::jsonb end
  from (select naturecare_private.order_delivered_count(o.id) n) c
  left join public.marketers legacy on o.order_source = 'operations' and legacy.id = o.marketer_id
  cross join lateral (
    select case when legacy.id is not null then (select profit from public.order_profits where order_id = o.id)
      else (select sum(i.qty * s.marketer_profit) from public.order_items i
        join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id) end profit
  ) money
$$;

alter function public.admin_order_details(uuid) rename to admin_order_details_before_profit_balances;
alter function public.admin_order_details_before_profit_balances(uuid) set schema naturecare_private;
revoke all on function naturecare_private.admin_order_details_before_profit_balances(uuid) from public, anon, authenticated, service_role;
create function public.admin_order_details(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  details jsonb := naturecare_private.admin_order_details_before_profit_balances(p_order);
  o public.orders;
  allow_balances boolean := public.console_can_access('rewards', false);
  profits jsonb;
begin
  select * into strict o from public.orders where id = p_order;
  profits := naturecare_private.admin_order_profit_rows(o, allow_balances);
  if profits = '[]'::jsonb and o.order_source = 'operations' and details ->> 'marketer_profit' is not null then
    profits := jsonb_build_array(jsonb_build_object('role', 'marketer', 'name', details ->> 'marketer',
      'profit', details -> 'marketer_profit'));
  end if;
  return details || jsonb_build_object('profits', profits, 'can_view_profit_balances', allow_balances,
    'profit_pending_settlement', o.fulfillment_type = 'shipping' and o.status = 'delivered' and o.cod_state is distinct from 'settled');
end $$;
revoke all on function public.admin_order_details(uuid) from public, anon;
grant execute on function public.admin_order_details(uuid) to authenticated;
revoke all on function naturecare_private.order_share_participants(uuid),
  naturecare_private.credit_order_profit(uuid, text),
  naturecare_private.admin_order_profit_rows(public.orders, boolean) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
