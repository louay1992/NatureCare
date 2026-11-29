-- Earnings of the sales team: one immutable ledger per person, approved by the owner on 2026-11-29.
--
--  * Profit is due when the order is delivered, from the shares saved on each order line at the time of the order:
--    marketer = qty x marketer_profit; supervisor = qty x (marketer_price - admin_price);
--    sales manager and deputy = qty x their saved per-unit share (the rate is set by the administration, 0 until set).
--  * Returning a delivered order reverses exactly what that order credited, to every person it credited.
--  * Deductions and rewards from the administration (reason required); the company funds its rewards.
--  * A supervisor's reward to a marketer of her team moves money from her balance to the marketer's, never more than
--    the supervisor's available balance.
--  * A negative balance is allowed after a return or a deduction; the administration is alerted with the person, the
--    amount and the reason. Later profit covers it. A withdrawal can never exceed the available balance.
--  * Withdrawal rules are set in the console and read by the apps. A withdrawal request holds its amount at once; a
--    rejected request releases it; a paid one stays deducted.
-- Every movement is a row with a unique key, so nothing can be counted twice. Rows are never updated or deleted.

-- 1) Shares of the sales manager and the deputy, saved per order line like the other shares.
alter table public.commerce_settings
  add column manager_rate numeric(7,2) not null default 0 check (manager_rate between 0 and 100),
  add column deputy_rate numeric(7,2) not null default 0 check (deputy_rate between 0 and 100),
  add column withdrawals_enabled boolean not null default false,
  add column withdrawal_min numeric(12,2) not null default 0 check (withdrawal_min >= 0),
  add column withdrawal_note text not null default '' check (length(withdrawal_note) <= 500);

alter table public.order_price_snapshots
  add column manager_auth_id uuid references auth.users(id) on delete set null,
  add column deputy_auth_id uuid references auth.users(id) on delete set null,
  add column manager_share numeric(12,2) not null default 0 check (manager_share >= 0),
  add column deputy_share numeric(12,2) not null default 0 check (deputy_share >= 0);

create function naturecare_private.snapshot_leader_shares() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams; s public.commerce_settings;
begin
  select * into t from public.sales_teams where id = new.team_id;
  select * into s from public.commerce_settings where id;
  new.manager_auth_id := t.manager_id;
  new.deputy_auth_id := t.deputy_id;
  new.manager_share := case when t.manager_id is null then 0 else round(new.admin_price * coalesce(s.manager_rate, 0) / 100, 2) end;
  new.deputy_share := case when t.deputy_id is null then 0 else round(new.admin_price * coalesce(s.deputy_rate, 0) / 100, 2) end;
  return new;
end $$;
revoke all on function naturecare_private.snapshot_leader_shares() from public, anon, authenticated;
create trigger nc_snapshot_leader_shares before insert on public.order_price_snapshots
  for each row execute function naturecare_private.snapshot_leader_shares();

-- 2) The ledger.
create table naturecare_private.ledger_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  role text check (role in ('marketer', 'supervisor', 'manager', 'deputy')),
  kind text not null check (kind in ('order_profit', 'order_return', 'admin_deduction', 'admin_reward',
    'team_reward_out', 'team_reward_in', 'withdrawal', 'withdrawal_release')),
  amount numeric(12,2) not null check (amount <> 0),
  order_id uuid references public.orders(id),
  ref_id uuid,
  reason text check (length(reason) <= 300),
  actor uuid,
  dedupe_key text not null unique,
  created_at timestamptz not null default now()
);
create index ledger_entries_user on naturecare_private.ledger_entries(user_id, created_at desc, id desc);
create index ledger_entries_order on naturecare_private.ledger_entries(order_id);

create function naturecare_private.ledger_immutable() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'حركات كشف الحساب لا تُعدَّل ولا تُحذف'; end $$;
create trigger nc_ledger_immutable before update or delete on naturecare_private.ledger_entries
  for each row execute function naturecare_private.ledger_immutable();

create table naturecare_private.withdrawals (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  note text check (length(note) <= 300)
);
create index withdrawals_user on naturecare_private.withdrawals(user_id, requested_at desc);
create index withdrawals_pending on naturecare_private.withdrawals(requested_at) where status = 'pending';
revoke all on naturecare_private.ledger_entries, naturecare_private.withdrawals from public, anon, authenticated;

create function naturecare_private.person_name(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select name from naturecare_private.staff_accounts where user_id = p_user),
    (select coalesce(nullif(raw_user_meta_data ->> 'name', ''), email) from auth.users where id = p_user), 'مستخدم')
$$;
create function naturecare_private.ledger_balance(p_user uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount), 0) from naturecare_private.ledger_entries where user_id = p_user
$$;

-- One writer per person at a time; tells the administration when the balance goes (or stays) below zero.
create function naturecare_private.ledger_add(p_user uuid, p_role text, p_kind text, p_amount numeric, p_order uuid,
  p_ref uuid, p_reason text, p_actor uuid, p_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare before numeric; after numeric; n int;
begin
  if p_user is null or round(coalesce(p_amount, 0), 2) = 0 then return false; end if;
  perform pg_advisory_xact_lock(61372, hashtext(p_user::text));
  before := naturecare_private.ledger_balance(p_user);
  insert into naturecare_private.ledger_entries(user_id, role, kind, amount, order_id, ref_id, reason, actor, dedupe_key)
  values (p_user, p_role, p_kind, round(p_amount, 2), p_order, p_ref, nullif(btrim(coalesce(p_reason, '')), ''), p_actor, p_key)
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;
  after := before + round(p_amount, 2);
  if after < 0 and p_amount < 0 then
    perform public.notify('admin', null, 'negative_balance', 'warning',
      'رصيد سالب: ' || naturecare_private.person_name(p_user),
      'الرصيد ' || to_char(after, 'FM999999999990.00') || ' ل.س بعد ' ||
      case p_kind when 'order_return' then 'مرتجع' when 'admin_deduction' then 'حسم' else 'حركة' end ||
      coalesce(' — ' || nullif(btrim(coalesce(p_reason, '')), ''), ''), p_order);
  end if;
  return true;
end $$;
revoke all on function naturecare_private.person_name(uuid), naturecare_private.ledger_balance(uuid),
  naturecare_private.ledger_add(uuid, text, text, numeric, uuid, uuid, text, uuid, text) from public, anon, authenticated;

-- 3) Delivery credits the saved shares; a return of a delivered order reverses them.
create function naturecare_private.order_shares(p_order uuid)
returns table(user_id uuid, role text, amount numeric)
language sql stable security definer set search_path = '' as $$
  select x.user_id, x.role, sum(x.amount) from (
    select m.auth_user_id user_id, 'marketer' role, i.qty * s.marketer_profit amount
      from public.order_items i join public.order_price_snapshots s on s.item_id = i.id
      join public.marketer_memberships m on m.id = s.membership_id where i.order_id = p_order
    union all select s.supervisor_auth_id, 'supervisor', i.qty * (s.marketer_price - s.admin_price)
      from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = p_order
    union all select s.manager_auth_id, 'manager', i.qty * s.manager_share
      from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = p_order
    union all select s.deputy_auth_id, 'deputy', i.qty * s.deputy_share
      from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = p_order
  ) x where x.user_id is not null group by x.user_id, x.role having round(sum(x.amount), 2) <> 0
$$;
revoke all on function naturecare_private.order_shares(uuid) from public, anon, authenticated;

create function naturecare_private.order_earnings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.order_source <> 'marketer_app' or new.status is not distinct from old.status then return new; end if;
  if new.status = 'delivered' then
    for r in select * from naturecare_private.order_shares(new.id) order by user_id, role loop
      perform naturecare_private.ledger_add(r.user_id, r.role, 'order_profit', r.amount, new.id, null,
        'تسليم طلب رقم ' || new.order_no, null, 'deliver:' || new.id || ':' || r.role || ':' || r.user_id);
    end loop;
  elsif new.status = 'returned' and old.status = 'delivered' then
    -- Reverse what was actually credited for this order, person by person and share by share.
    for r in select e.user_id, e.role, sum(e.amount) amount from naturecare_private.ledger_entries e
      where e.order_id = new.id and e.kind = 'order_profit' group by e.user_id, e.role order by e.user_id, e.role loop
      perform naturecare_private.ledger_add(r.user_id, r.role, 'order_return', -r.amount, new.id, null,
        'مرتجع طلب رقم ' || new.order_no, null, 'return:' || new.id || ':' || r.role || ':' || r.user_id);
    end loop;
  end if;
  return new;
end $$;
revoke all on function naturecare_private.order_earnings() from public, anon, authenticated;
create trigger nc_order_earnings after update of status on public.orders
  for each row when (new.order_source = 'marketer_app') execute function naturecare_private.order_earnings();

-- Returns of delivered app orders are now an approved settlement path (stock comes back through return_order).
create or replace function naturecare_private.marketer_order_transition() returns trigger
language plpgsql security definer set search_path='' as $$
declare wh uuid; need record; held bigint; available bigint;
begin
 if old.order_source<>'marketer_app' then return new; end if;
 if old.fulfillment_warehouse_id is not null and new.fulfillment_warehouse_id is distinct from old.fulfillment_warehouse_id then raise exception 'مصدر المخزون التاريخي محفوظ'; end if;
 if old.status in ('delivered','cancelled','returned') and new.status is distinct from old.status
  and not (old.status='delivered' and new.status='returned') then raise exception 'الطلب مغلق؛ استخدم مسار تسوية معتمد'; end if;
 if row(new.order_source,new.membership_id,new.province_id,new.area_id,new.marketer_id,new.governorate,new.delivery_fee)
 is distinct from row(old.order_source,old.membership_id,old.province_id,old.area_id,old.marketer_id,old.governorate,old.delivery_fee) then
  raise exception 'بيانات الطلب المالية والتغطية محفوظة؛ استخدم مسار تعديل متوافق'; end if;
 if new.status='returned' and old.status<>'returned' and old.status<>'delivered' then raise exception 'يمكن إرجاع الطلبات المُسلَّمة فقط'; end if;
 if exists(select 1 from public.stock_reservations where order_id=old.id) and (new.captain_id is distinct from old.captain_id or new.status='assigned' and old.status<>'assigned') then
  raise exception 'لا يمكن نقل طلب بعد حجز مخزونه'; end if;
 if new.captain_id is distinct from old.captain_id and new.captain_id is not null and not exists(select 1 from public.delivery_areas a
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

-- 4) What each person sees: balance, held withdrawals, the full statement and the rules.
create function naturecare_private.statement_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'balance', naturecare_private.ledger_balance(p_user),
    'held', coalesce((select sum(amount) from naturecare_private.withdrawals where user_id = p_user and status = 'pending'), 0),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'role', e.role, 'amount', e.amount,
        'order_no', o.order_no, 'reason', e.reason, 'at', e.created_at) order by e.created_at desc, e.id desc)
      from (select * from naturecare_private.ledger_entries where user_id = p_user order by created_at desc, id desc limit 300) e
      left join public.orders o on o.id = e.order_id), '[]'::jsonb),
    'withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'amount', w.amount, 'status', w.status,
        'requested_at', w.requested_at, 'decided_at', w.decided_at, 'note', w.note) order by w.requested_at desc)
      from (select * from naturecare_private.withdrawals where user_id = p_user order by requested_at desc limit 50) w), '[]'::jsonb),
    'settings', (select jsonb_build_object('enabled', coalesce(s.withdrawals_enabled, false), 'min', coalesce(s.withdrawal_min, 0),
        'note', coalesce(s.withdrawal_note, '')) from (select 1) x left join public.commerce_settings s on s.id))
$$;
revoke all on function naturecare_private.statement_json(uuid) from public, anon, authenticated;

create function public.earnings_my_statement() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id();
begin
  if me is null or not exists (select 1 from naturecare_private.staff_accounts where user_id = me)
    or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'يتطلب حساب فريق المبيعات'; end if;
  return naturecare_private.statement_json(me);
end $$;

create function public.earnings_request_withdrawal(p_id uuid, p_amount numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); s public.commerce_settings; w naturecare_private.withdrawals; bal numeric;
begin
  if me is null or not exists (select 1 from naturecare_private.staff_accounts where user_id = me)
    or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'يتطلب حساب فريق المبيعات'; end if;
  if p_id is null then raise exception 'طلب غير صالح'; end if;
  select * into w from naturecare_private.withdrawals where id = p_id;
  if found then
    if w.user_id <> me then raise exception 'طلب غير صالح'; end if;
    return naturecare_private.statement_json(me); -- the same request again (lost reply)
  end if;
  select * into s from public.commerce_settings where id;
  if not coalesce(s.withdrawals_enabled, false) then raise exception 'السحب غير مفعّل حالياً'; end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'اكتبي مبلغاً صحيحاً'; end if;
  if p_amount < coalesce(s.withdrawal_min, 0) then raise exception 'أقل مبلغ للسحب %', s.withdrawal_min; end if;
  perform pg_advisory_xact_lock(61372, hashtext(me::text));
  bal := naturecare_private.ledger_balance(me);
  if p_amount > bal then raise exception 'المبلغ أكبر من الرصيد المتاح'; end if;
  insert into naturecare_private.withdrawals(id, user_id, amount) values (p_id, me, p_amount);
  perform naturecare_private.ledger_add(me, null, 'withdrawal', -p_amount, null, p_id, 'طلب سحب', me, 'withdraw:' || p_id);
  return naturecare_private.statement_json(me);
end $$;

-- 5) A supervisor rewards a marketer of her own team from her own available balance.
create function public.earnings_team_reward(p_id uuid, p_member uuid, p_amount numeric, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); m public.marketer_memberships; note text := btrim(coalesce(p_reason, ''));
begin
  if p_id is null or p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'اكتبي مبلغاً صحيحاً'; end if;
  if length(note) not between 3 and 300 then raise exception 'اكتبي سبب المكافأة'; end if;
  select mm.* into m from public.marketer_memberships mm join public.sales_teams t on t.id = mm.team_id
    where mm.id = p_member and mm.status = 'approved' and t.supervisor_auth_id = me and t.active;
  if m.id is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'غير مسموح'; end if;
  if exists (select 1 from naturecare_private.ledger_entries where dedupe_key = 'teamreward:' || p_id || ':out') then
    return naturecare_private.statement_json(me); end if;
  perform pg_advisory_xact_lock(61372, hashtext(me::text));
  if p_amount > naturecare_private.ledger_balance(me) then raise exception 'المكافأة أكبر من رصيدك المتاح'; end if;
  perform naturecare_private.ledger_add(me, 'supervisor', 'team_reward_out', -p_amount, null, p_id,
    'مكافأة إلى ' || m.name || ' — ' || note, me, 'teamreward:' || p_id || ':out');
  perform naturecare_private.ledger_add(m.auth_user_id, 'marketer', 'team_reward_in', p_amount, null, p_id,
    'مكافأة من المشرفة — ' || note, me, 'teamreward:' || p_id || ':in');
  return naturecare_private.statement_json(me);
end $$;

-- 6) The administration: overview, one person's statement, deductions and rewards, withdrawals, settings.
create function public.earnings_admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return jsonb_build_object(
    'people', coalesce((select jsonb_agg(p order by p.balance, p.name) from (
      select a.user_id id, a.name, a.phone, a.role, naturecare_private.ledger_balance(a.user_id) balance,
        coalesce((select sum(amount) from naturecare_private.withdrawals w where w.user_id = a.user_id and w.status = 'pending'), 0) held,
        (select max(created_at) from naturecare_private.ledger_entries e where e.user_id = a.user_id) last_at
      from naturecare_private.staff_accounts a where a.role <> 'captain') p), '[]'::jsonb),
    'negative', coalesce((select jsonb_agg(n order by n.balance) from (
      select a.user_id id, a.name, a.role, naturecare_private.ledger_balance(a.user_id) balance,
        (select jsonb_build_object('kind', e.kind, 'amount', e.amount, 'reason', e.reason, 'at', e.created_at)
          from naturecare_private.ledger_entries e where e.user_id = a.user_id and e.amount < 0 and e.kind in ('order_return', 'admin_deduction')
          order by e.created_at desc, e.id desc limit 1) cause
      from naturecare_private.staff_accounts a where naturecare_private.ledger_balance(a.user_id) < 0) n), '[]'::jsonb),
    'withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'user_id', w.user_id, 'name', naturecare_private.person_name(w.user_id),
        'amount', w.amount, 'requested_at', w.requested_at, 'balance', naturecare_private.ledger_balance(w.user_id)) order by w.requested_at)
      from naturecare_private.withdrawals w where w.status = 'pending'), '[]'::jsonb),
    'settings', (select jsonb_build_object('enabled', coalesce(s.withdrawals_enabled, false), 'min', coalesce(s.withdrawal_min, 0),
        'note', coalesce(s.withdrawal_note, ''), 'manager_rate', coalesce(s.manager_rate, 0), 'deputy_rate', coalesce(s.deputy_rate, 0))
      from (select 1) x left join public.commerce_settings s on s.id),
    'unbooked', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'order_no', o.order_no, 'delivered_at', o.delivered_at) order by o.order_no)
      from public.orders o where o.order_source = 'marketer_app' and o.status = 'delivered'
      and not exists (select 1 from naturecare_private.ledger_entries e where e.order_id = o.id)), '[]'::jsonb));
end $$;

create function public.earnings_admin_statement(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return naturecare_private.statement_json(p_user) || jsonb_build_object('name', naturecare_private.person_name(p_user));
end $$;

create function public.earnings_admin_adjust(p_id uuid, p_user uuid, p_kind text, p_amount numeric, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare note text := btrim(coalesce(p_reason, '')); me uuid := public.current_business_auth_id();
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if p_id is null or p_kind not in ('deduction', 'reward') then raise exception 'طلب غير صالح'; end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'اكتب مبلغاً صحيحاً'; end if;
  if length(note) not between 3 and 300 then raise exception 'اكتب السبب (3 أحرف على الأقل)'; end if;
  if not exists (select 1 from naturecare_private.staff_accounts where user_id = p_user and role <> 'captain') then raise exception 'اختر حساباً من فريق المبيعات'; end if;
  perform naturecare_private.ledger_add(p_user, null, case p_kind when 'deduction' then 'admin_deduction' else 'admin_reward' end,
    case p_kind when 'deduction' then -p_amount else p_amount end, null, p_id, note, me, 'adjust:' || p_id);
end $$;

create function public.earnings_admin_withdrawal(p_id uuid, p_paid boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare w naturecare_private.withdrawals; me uuid := public.current_business_auth_id();
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  select * into w from naturecare_private.withdrawals where id = p_id for update;
  if not found then raise exception 'طلب السحب غير موجود'; end if;
  if w.status <> 'pending' then raise exception 'تمت معالجة طلب السحب سابقاً'; end if;
  if p_paid is null then raise exception 'اختر القرار'; end if;
  update naturecare_private.withdrawals set status = case when p_paid then 'paid' else 'rejected' end,
    decided_at = now(), decided_by = me, note = nullif(btrim(coalesce(p_note, '')), '') where id = p_id;
  if not p_paid then
    perform naturecare_private.ledger_add(w.user_id, null, 'withdrawal_release', w.amount, null, p_id,
      'رفض طلب السحب' || coalesce(' — ' || nullif(btrim(coalesce(p_note, '')), ''), ''), me, 'withdraw-release:' || p_id);
  end if;
end $$;

create function public.earnings_save_settings(p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if not exists (select 1 from public.commerce_settings where id) then raise exception 'احفظ حدود نسبة المشرفة أولاً'; end if;
  update public.commerce_settings set
    withdrawals_enabled = coalesce((p_data ->> 'enabled')::boolean, withdrawals_enabled),
    withdrawal_min = coalesce((p_data ->> 'min')::numeric, withdrawal_min),
    withdrawal_note = coalesce(btrim(p_data ->> 'note'), withdrawal_note),
    manager_rate = coalesce((p_data ->> 'manager_rate')::numeric, manager_rate),
    deputy_rate = coalesce((p_data ->> 'deputy_rate')::numeric, deputy_rate),
    updated_at = now()
  where id;
end $$;

-- Orders delivered before the ledger existed are credited only when the administration asks for it (idempotent).
create function public.earnings_book_delivered(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; r record;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  select * into o from public.orders where id = p_order and order_source = 'marketer_app' and status = 'delivered' for update;
  if not found then raise exception 'الطلب ليس طلب مسوّقة مسلَّماً'; end if;
  for r in select * from naturecare_private.order_shares(o.id) order by user_id, role loop
    perform naturecare_private.ledger_add(r.user_id, r.role, 'order_profit', r.amount, o.id, null,
      'تسليم طلب رقم ' || o.order_no, public.current_business_auth_id(), 'deliver:' || o.id || ':' || r.role || ':' || r.user_id);
  end loop;
end $$;

revoke all on function public.earnings_my_statement(), public.earnings_request_withdrawal(uuid, numeric),
  public.earnings_team_reward(uuid, uuid, numeric, text), public.earnings_admin_overview(), public.earnings_admin_statement(uuid),
  public.earnings_admin_adjust(uuid, uuid, text, numeric, text), public.earnings_admin_withdrawal(uuid, boolean, text),
  public.earnings_save_settings(jsonb), public.earnings_book_delivered(uuid) from public, anon;
grant execute on function public.earnings_my_statement(), public.earnings_request_withdrawal(uuid, numeric),
  public.earnings_team_reward(uuid, uuid, numeric, text), public.earnings_admin_overview(), public.earnings_admin_statement(uuid),
  public.earnings_admin_adjust(uuid, uuid, text, numeric, text), public.earnings_admin_withdrawal(uuid, boolean, text),
  public.earnings_save_settings(jsonb), public.earnings_book_delivered(uuid) to authenticated;
