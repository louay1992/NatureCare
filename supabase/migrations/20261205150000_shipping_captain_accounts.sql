-- Shipping money follows the delivery captain, not the shipping company (owner, 5 December 2026).
--
-- * The administration deals only with the delivery captain who runs the shipping areas. When the shipping company
--   delivers a parcel, the order's price falls on that captain as owed to NatureCare, by the same rule as a delivery
--   order (deliver_order: the products' price, or their list price in list-price mode). The amount enters his custody
--   ledger, his balance, his statements and the administration's statement of his account like any delivered order.
--   A prepaid order (Sham Cash to the administration) owes nothing.
-- * NatureCare has no claim on the company any more, so the order's money state is 'settled' at delivery: the marketer's
--   and the team's profit is credited then, like a delivery order (the trigger of 20261202050000 does it), and the sales
--   engine, goals and challenges read the order as collected.
-- * The captain has two balances: «التوصيل» and «الشحن». Every custody entry carries the balance it belongs to: an
--   order's entries follow the order's kind, a payment's entries follow the balance the administration received it
--   against (receive_captain_payment(..., p_scope)), everything else is delivery. The total is unchanged.
-- * What a shipping company owes the captain is between them. He records each payment he receives from a company and
--   the orders it pays (with the fee the company kept), follows the parcels not yet paid or not yet delivered, searches
--   any of his shipping orders, and voids a payment he recorded by mistake. The administration does not record
--   company settlements any more: admin_record_carrier_settlement and admin_write_off_shipping_order are removed, and
--   the earlier statements stay as history (carrier_settlements).
-- * An order the company delivered and had not paid yet moves onto its captain now (custody entry dated today, the
--   profit credited once).
begin;
set local lock_timeout = '5s';

-- 1) The balance each custody entry and each payment belongs to -----------------------------------------------------
alter table naturecare_private.custody_entries
  add column scope text not null default 'delivery' check (scope in ('delivery','shipping'));
alter table public.captain_payments
  add column scope text not null default 'delivery' check (scope in ('delivery','shipping')),
  add constraint captain_payments_scope_kind check (scope = 'delivery' or kind = 'payment');

create function naturecare_private.trg_custody_scope() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.order_id is not null and new.kind in ('collection','collection_reversal','collection_adjust') then
    new.scope := coalesce((select case when o.fulfillment_type = 'shipping' then 'shipping' else 'delivery' end
      from public.orders o where o.id = new.order_id), 'delivery');
  elsif new.payment_id is not null then
    -- A reversal follows the payment's first entry (the payment may be gone after a delete); the first entry follows
    -- the payment.
    new.scope := coalesce((select e.scope from naturecare_private.custody_entries e where e.payment_id = new.payment_id order by e.seq limit 1),
      (select p.scope from public.captain_payments p where p.id = new.payment_id), 'delivery');
  else
    new.scope := 'delivery';
  end if;
  return new;
end $$;
revoke all on function naturecare_private.trg_custody_scope() from public, anon, authenticated;
create trigger nc_custody_scope before insert on naturecare_private.custody_entries
  for each row execute function naturecare_private.trg_custody_scope();
create index custody_entries_captain_scope on naturecare_private.custody_entries (captain_id, scope);
-- The scope of a payment's later entries is read from its first entry.
create index custody_entries_payment on naturecare_private.custody_entries (payment_id) where payment_id is not null;

-- The balance a receipt was taken against never changes afterwards (the table stays writable by the administration):
-- a receipt booked against the wrong balance is deleted and recorded again.
create function naturecare_private.trg_payment_scope_kept() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.scope is distinct from old.scope then
    raise exception 'الرصيد الذي استُلمت عليه الدفعة لا يتغيّر؛ احذفها وسجّلها على الرصيد الآخر'; end if;
  return new;
end $$;
revoke all on function naturecare_private.trg_payment_scope_kept() from public, anon, authenticated;
create trigger nc_payment_scope_kept before update on public.captain_payments
  for each row execute function naturecare_private.trg_payment_scope_kept();

-- Orders and the administration's receipts carry their balance; what he spends from his cash otherwise (a pickup he
-- pays out, cash handed to another captain, a deposit, a fee) belongs to neither. The two balances are worked out by
-- walking his ledger in order (at, seq), so each movement lands where it stood when it happened:
-- * an order's entry and a receipt go to their own balance;
-- * other spending uses up the delivery balance first, then the shipping balance, and only what is beyond both stays
--   on delivery; other money coming in goes to delivery;
-- * a delivery balance below zero is covered by the shipping balance at once; a shipping credit (a parcel sent back
--   or reduced after its receipt) waits for his next parcels, and what is left of it at the end goes to delivery: the
--   shipping balance is never below zero;
-- * an order and a payment count once, at their amount now, where they were first recorded (the order's delivery, the
--   payment's recording), as a restore rebuilds them: an order sent back or corrected, a deleted, edited or moved
--   payment, and cash he sent to another captain that was given back, drop out or change in place. Cash or a deposit
--   he received that is later taken back stays two movements: what came in went to delivery, and what goes back out
--   is spent at its own time like any other. So money spent from a parcel that later came back whole never returns
--   as shipping debt when the spending is undone, and the split is the same after a restore.
-- The two always add up to his custody.
create function naturecare_private.custody_scope_split(p_captain uuid, out delivery numeric, out shipping numeric)
language plpgsql stable security definer set search_path = '' as $$
declare r record; a numeric; from_d numeric; from_s numeric; m numeric;
begin
  delivery := 0; shipping := 0;
  -- A captain with no shipping movement has everything on delivery.
  if not exists (select 1 from naturecare_private.custody_entries e where e.captain_id = p_captain and e.scope = 'shipping') then
    select coalesce(sum(e.amount), 0) into delivery from naturecare_private.custody_entries e where e.captain_id = p_captain;
    return;
  end if;
  for r in
    with e as materialized (
      select e.at, e.seq, e.amount, e.scope, e.kind,
        case when e.order_id is not null and e.kind in ('collection','collection_reversal','collection_adjust') then 'o'
          when e.payment_id is not null then 'p' when e.peer_transfer_id is not null then 't'
          when e.invest_deposit_id is not null then 'd' end src_kind,
        case when e.order_id is not null and e.kind in ('collection','collection_reversal','collection_adjust') then e.order_id
          else coalesce(e.payment_id, e.peer_transfer_id, e.invest_deposit_id) end src
      from naturecare_private.custody_entries e where e.captain_id = p_captain),
    -- Each order, payment, transfer or deposit: its first entry, and the sum of its entries.
    f as (select distinct on (e.src_kind, e.src) e.src_kind, e.src, e.at, e.seq, e.amount, e.scope from e
      where e.src is not null order by e.src_kind, e.src, e.at, e.seq),
    g as (select e.src_kind, e.src, sum(e.amount) amount, bool_or(e.kind = 'admin_payment') pay from e
      where e.src is not null group by e.src_kind, e.src)
    select x.amount, x.scope, x.own from (
      select e.at, e.seq, e.amount, e.scope, false own from e where e.src is null
      union all
      -- Money that came in from another captain or a deposit: each movement on its own.
      select e.at, e.seq, e.amount, e.scope, false from e join f on f.src_kind = e.src_kind and f.src = e.src
      where f.src_kind in ('t','d') and f.amount > 0
      union all
      select case f.src_kind
          when 'o' then coalesce((select coalesce(o.delivered_at, o.status_at, o.created_at) from public.orders o where o.id = f.src), f.at)
          when 'p' then coalesce((select p.created_at from public.captain_payments p where p.id = f.src), f.at)
          else f.at end,
        f.seq, g.amount, f.scope, f.src_kind = 'o' or g.pay
      from f join g on g.src_kind = f.src_kind and g.src = f.src
      where not (f.src_kind in ('t','d') and f.amount > 0) and g.amount <> 0) x
    order by x.at, x.seq
  loop
    if r.own then
      if r.scope = 'shipping' then shipping := shipping + r.amount; else delivery := delivery + r.amount; end if;
    elsif r.amount < 0 then
      a := -r.amount;
      from_d := least(a, greatest(delivery, 0));
      from_s := least(a - from_d, greatest(shipping, 0));
      delivery := delivery - (a - from_s);
      shipping := shipping - from_s;
    else
      delivery := delivery + r.amount;
    end if;
    if delivery < 0 and shipping > 0 then
      m := least(-delivery, shipping); delivery := delivery + m; shipping := shipping - m;
    end if;
  end loop;
  if shipping < 0 then delivery := delivery + shipping; shipping := 0; end if;
end $$;
revoke all on function naturecare_private.custody_scope_split(uuid) from public, anon, authenticated;

create function naturecare_private.custody_scope_balance(p_captain uuid, p_scope text) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when p_scope = 'shipping' then s.shipping else s.delivery end
  from naturecare_private.custody_scope_split(p_captain) s
$$;
revoke all on function naturecare_private.custody_scope_balance(uuid, text) from public, anon, authenticated;

-- Read by the captain_balances view (security invoker): the administration and the captain himself only.
create function public.captain_shipping_balance(p_captain uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null or public.is_admin() or public.my_captain_id() = p_captain
    then naturecare_private.custody_scope_balance(p_captain, 'shipping') else 0 end
$$;
revoke all on function public.captain_shipping_balance(uuid) from public, anon;
grant execute on function public.captain_shipping_balance(uuid) to authenticated;

do $$
declare v text; n text;
begin
  v := pg_get_viewdef('public.captain_balances'::regclass, true);
  n := regexp_replace(v, '\s+FROM captains c;?\s*$', E',\n    captain_shipping_balance(id) AS shipping_balance\n   FROM captains c');
  if n = v then raise exception 'captain_balances: FROM clause not found'; end if;
  execute 'create or replace view public.captain_balances with (security_invoker = true) as ' || n;
end $$;

-- 2) Receiving a payment against one balance --------------------------------------------------------------------
drop function public.receive_captain_payment(uuid, uuid, numeric, text);
create function public.receive_captain_payment(p_id uuid, p_captain uuid, p_amount numeric, p_note text, p_scope text default 'delivery')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  receipt public.captain_payments;
  outstanding numeric;
  memo text := nullif(btrim(p_note), '');
  scope text := coalesce(p_scope, 'delivery');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if scope not in ('delivery','shipping') then raise exception 'اختر الرصيد: التوصيل أو الشحن'; end if;
  if p_id is null or p_amount is null or not (p_amount between 0.01 and 9999999999.99)
      or p_amount <> round(p_amount, 2) then raise exception 'مبلغ الدفعة غير صالح'; end if;

  -- Serialize receipts for this captain before reading the outstanding balance.
  perform 1 from public.captains where id = p_captain for update;
  if not found then raise exception 'حساب الكابتن غير موجود'; end if;
  select * into receipt from public.captain_payments where id = p_id;
  if found then
    if receipt.captain_id = p_captain and receipt.amount = p_amount and receipt.note is not distinct from memo
      and receipt.scope = scope then
      return receipt.id;
    end if;
    raise exception 'سُجّلت دفعة أخرى بهذا المرجع. راجع الكشف.';
  end if;
  select balance into strict outstanding from public.captain_balances where captain_id = p_captain;
  if p_amount > outstanding then raise exception 'الدفعة تتجاوز المبلغ المطلوب حالياً. حدّث الكشف.'; end if;
  if p_amount > naturecare_private.custody_scope_balance(p_captain, scope) then
    raise exception 'الدفعة تتجاوز رصيد % الحالي. حدّث الكشف.', case scope when 'shipping' then 'الشحن' else 'التوصيل' end; end if;
  insert into public.captain_payments(id, captain_id, amount, note, scope) values (p_id, p_captain, p_amount, memo, scope);
  return p_id;
end $$;
revoke all on function public.receive_captain_payment(uuid, uuid, numeric, text, text) from public, anon;
grant execute on function public.receive_captain_payment(uuid, uuid, numeric, text, text) to authenticated;

-- One handover split into a delivery receipt and a shipping receipt of the same amount is two receipts: the duplicate
-- guard (20261130001100) now tells the balances apart. Everything else in it is as it was.
create or replace function public.trg_dup_guard() returns trigger language plpgsql security definer set search_path='' as $$begin
 if tg_table_name='captain_payments' then
  perform public.guard_once('cp|'||new.captain_id||'|'||new.amount||'|'||coalesce(new.note,'')||'|'||new.scope,15);
 elsif tg_table_name='marketer_payments' then
  perform public.guard_once('mp|'||new.marketer_id||'|'||new.amount||'|'||coalesce(new.note,''),15);
 elsif tg_table_name='orders' then
  if new.order_source in ('marketer_app','captain_sale') then return new; end if;
  if not exists(select 1 from public.order_submissions where actor_id=auth.uid() and request_id::text=current_setting('app.order_submission',true) and order_id is null) then
   perform public.guard_once('o|'||coalesce(auth.uid()::text,'')||'|'||new.customer_name||'|'||coalesce(new.customer_phone,'')||'|'||coalesce(new.captain_id::text,'')||'|'||coalesce(new.note,''),15);
  end if;
 end if;
 return new;
end $$;

-- 3) Delivery by the company: the price falls on the captain; NatureCare's money is settled -----------------------
create or replace function public.shipping_deliver(p_order uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); n text := nullif(btrim(coalesce(p_note, '')), '');
  prepaid boolean; owed numeric;
begin
  if o.status <> 'in_delivery' or o.shipping_stage not in ('handed_to_carrier','in_transit','arrived','delivery_failed') then
    raise exception 'الطلب ليس عند شركة الشحن'; end if;
  prepaid := o.payment_method = 'shamcash_prepaid';
  owed := case when prepaid then 0
    when coalesce((select value from public.settings where key = 'price_mode'), 'actual') = 'list' then o.list_total
    else o.items_total end;
  perform set_config('naturecare.shipping_op', 'on', true);
  update public.orders set status = 'delivered', delivered_at = now(), owed_amount = owed,
    cod_amount = case when prepaid then 0 else total end, cod_state = 'settled', shipping_stage = 'delivered_by_carrier',
    captain_note = coalesce(n, captain_note) where id = p_order;
  perform set_config('naturecare.shipping_op', '', true);
  insert into public.order_events(order_id, status, note) values (p_order, 'delivered', coalesce(n, 'استلمها الزبون ودفع لشركة الشحن'));
end $$;

create or replace function naturecare_private.shipping_settled_earnings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select * from naturecare_private.order_shares(new.id) order by user_id, role loop
    perform naturecare_private.ledger_add(r.user_id, r.role, 'order_profit', r.amount, new.id, null,
      'تسليم طلب الشحن رقم ' || new.order_no, null, 'deliver:' || new.id || ':' || r.role || ':' || r.user_id);
  end loop;
  return new;
end $$;

-- 4) Orders the company delivered and had not paid yet move onto their captain ------------------------------------
-- The entry is dated now (past days' balances stay as they were) and recorded as a collection. Pieces already
-- returned (a partial return lowered only what the company owed) are not owed: the captain owes the kept pieces.
-- Also run by the backup restore (scripts/backup/operations.py) before it rebuilds the custody ledger, so a snapshot
-- taken before this change does not bring back parcels owed by no one. Returns how many orders moved.
create function naturecare_private.shipping_restore_repair() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.orders o set owed_amount = case
      when coalesce((select value from public.settings where key = 'price_mode'), 'actual') = 'list' then
        round(o.list_total * coalesce((select sum((i.qty - i.wallet_returned_qty) * i.list_price) / nullif(sum(i.qty * i.list_price), 0)
          from public.order_items i where i.order_id = o.id), 1), 2)
      else o.items_total - o.wallet_refunded_total end,
    cod_state = 'settled'
  where o.fulfillment_type = 'shipping' and o.status = 'delivered' and o.cod_state = 'due_from_carrier';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function naturecare_private.shipping_restore_repair() from public, anon, authenticated;

create temporary table shipping_moved on commit drop as
  select o.id from public.orders o
  where o.fulfillment_type = 'shipping' and o.status = 'delivered' and o.cod_state = 'due_from_carrier';
select naturecare_private.shipping_restore_repair();
-- The custody trigger saw a delivered order change its amount and wrote a correction; for these it is the collection.
update naturecare_private.custody_entries e set kind = 'collection', note = 'تحصيل طلب الشحن #' || o.order_no
from public.orders o
where o.id = e.order_id and e.order_id in (select id from shipping_moved) and e.kind = 'collection_adjust' and e.amount > 0;

-- 5) «حسابي»: the two balances, and the balance of every entry ---------------------------------------------------
alter function public.captain_account_overview(date, date) rename to captain_account_overview_before_scope;
alter function public.captain_account_overview_before_scope(date, date) set schema naturecare_private;
revoke all on function naturecare_private.captain_account_overview_before_scope(date, date) from public, anon, authenticated;

create function naturecare_private.is_shipping_officer(p_captain uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.delivery_areas a where a.captain_id = p_captain and a.fulfillment_mode = 'shipping')
    or exists(select 1 from public.orders o where o.captain_id = p_captain and o.fulfillment_type = 'shipping')
$$;
revoke all on function naturecare_private.is_shipping_officer(uuid) from public, anon, authenticated;

create function public.captain_account_overview(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb := naturecare_private.captain_account_overview_before_scope(p_from, p_to); me uuid := public.my_captain_id();
begin
  return result || (select jsonb_build_object('scopes', jsonb_build_object('delivery', s.delivery, 'shipping', s.shipping,
    'shipping_officer', naturecare_private.is_shipping_officer(me))) from naturecare_private.custody_scope_split(me) s);
end $$;
revoke all on function public.captain_account_overview(date, date) from public, anon;
grant execute on function public.captain_account_overview(date, date) to authenticated;

alter function naturecare_private.custody_row_json(bigint, timestamptz, text, numeric, text, uuid, uuid, uuid, text, text, numeric)
  rename to custody_row_json_before_scope;
create function naturecare_private.custody_row_json(p_seq bigint, p_at timestamptz, p_kind text, p_amount numeric, p_currency text,
  p_order uuid, p_payment uuid, p_withdrawal uuid, p_note text, p_source text, p_after numeric) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.custody_row_json_before_scope(p_seq, p_at, p_kind, p_amount, p_currency, p_order, p_payment,
      p_withdrawal, p_note, p_source, p_after)
    || jsonb_build_object('scope', coalesce((select e.scope from naturecare_private.custody_entries e where e.seq = p_seq), 'delivery'))
$$;
revoke all on function naturecare_private.custody_row_json(bigint, timestamptz, text, numeric, text, uuid, uuid, uuid, text, text, numeric),
  naturecare_private.custody_row_json_before_scope(bigint, timestamptz, text, numeric, text, uuid, uuid, uuid, text, text, numeric)
  from public, anon, authenticated;

-- 6) The captain's own accounts with the shipping companies ------------------------------------------------------
create table public.captain_carrier_payments (
  id uuid primary key default gen_random_uuid(),
  payment_no bigint generated always as identity,
  request_id uuid not null,
  captain_id uuid not null references public.captains(id),
  company_id uuid not null references public.shipping_companies(id),
  received_on date not null,
  received_amount numeric(14,2) not null check (received_amount >= 0),
  gross_amount numeric(14,2) not null default 0,
  fees_total numeric(14,2) not null default 0,
  expected_net numeric(14,2) not null default 0,
  difference numeric(14,2) not null default 0,
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  void_reason text check (void_reason is null or length(void_reason) between 1 and 300),
  voided_items jsonb,
  unique (captain_id, request_id)
);
create table public.captain_carrier_payment_items (
  payment_id uuid not null references public.captain_carrier_payments(id) on delete cascade,
  order_id uuid not null unique references public.orders(id),
  cod_amount numeric(12,2) not null,
  fee numeric(12,2) not null check (fee >= 0),
  primary key (payment_id, order_id)
);
create index captain_carrier_payments_captain on public.captain_carrier_payments (captain_id, company_id, created_at desc);
do $$declare t text; begin
  foreach t in array array['captain_carrier_payments','captain_carrier_payment_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('create policy subscription_required on public.%I as restrictive to authenticated using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()))', t);
    execute format('create policy owner_runtime_required on public.%I as restrictive to authenticated using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()))', t);
  end loop;
end $$;

-- Where a shipping order stands between the captain and its company.
create function naturecare_private.carrier_order_state(o public.orders) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists(select 1 from public.captain_carrier_payment_items i where i.order_id = o.id) then 'received'
    when o.status = 'delivered' and o.shipping_stage = 'delivered_by_carrier' then case
      when o.payment_method = 'shamcash_prepaid' or coalesce(o.cod_amount, 0) = 0 then 'prepaid'
      when o.cod_state = 'written_off' then 'written_off'
      when exists(select 1 from public.carrier_settlement_items i where i.order_id = o.id) then 'settled_by_admin'
      else 'due' end
    -- The customer refused it and the company is bringing it back: nothing to collect.
    when o.status = 'in_delivery' and o.shipping_stage = 'return_started' then 'returning'
    when o.status = 'in_delivery' then 'in_flight'
    when o.status in ('cancelled','returned') or o.shipping_stage in ('return_received','reassigned') then 'closed'
    else 'awaiting' end
$$;
revoke all on function naturecare_private.carrier_order_state(public.orders) from public, anon, authenticated;

create function naturecare_private.carrier_payment_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'payment_no', p.payment_no, 'company_id', p.company_id, 'company_name', c.name,
    'received_on', p.received_on, 'received_amount', p.received_amount, 'gross_amount', p.gross_amount, 'fees_total', p.fees_total,
    'expected_net', p.expected_net, 'difference', p.difference, 'note', p.note, 'created_at', p.created_at,
    'voided_at', p.voided_at, 'void_reason', p.void_reason,
    'items', case when p.voided_at is null then coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no,
        'customer_name', o.customer_name, 'waybill_no', o.waybill_no, 'cod_amount', i.cod_amount, 'fee', i.fee, 'net', i.cod_amount - i.fee)
        order by o.order_no) from public.captain_carrier_payment_items i join public.orders o on o.id = i.order_id
        where i.payment_id = p.id), '[]'::jsonb) else coalesce(p.voided_items, '[]'::jsonb) end)
  from public.captain_carrier_payments p join public.shipping_companies c on c.id = p.company_id where p.id = p_id
$$;
revoke all on function naturecare_private.carrier_payment_json(uuid) from public, anon, authenticated;

create function public.captain_carrier_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id();
begin
  if me is null then raise exception 'غير مسموح'; end if;
  return (with o as (
      select x.*, naturecare_private.carrier_order_state(x) st from public.orders x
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
        'received', jsonb_build_object('count', coalesce(sum(paid_orders), 0), 'payments', coalesce(sum(paid_count), 0),
          'total', coalesce(sum(paid_total), 0))),
      'companies', coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'active', active, 'tracking_url', tracking_url,
          'remit_days', remit_days,
          'due', jsonb_build_object('count', due_count, 'total', due_total, 'fees', due_fees, 'net', due_total - due_fees,
            'overdue', overdue, 'oldest', oldest_due),
          'in_flight', jsonb_build_object('count', flight_count, 'total', flight_total),
          'received', jsonb_build_object('count', paid_orders, 'payments', paid_count, 'total', paid_total, 'last_on', last_on))
        order by (due_count > 0) desc, name), '[]'::jsonb))
    from s);
end $$;

revoke all on function public.captain_carrier_overview() from public, anon;
grant execute on function public.captain_carrier_overview() to authenticated;

-- p_filters: state (due | in_flight | returning | received | all), company, search (#number, waybill, customer, phone), offset.
-- A search made of a phone's characters with at least 4 digits also matches the stored phone in its local form
-- (public.norm_phone): «0933 111 111», «0933-111-111», «+963 933 111 111» and «00963…» find the same orders, while a
-- waybill is still found as typed. Only a search in the international form (with + or 00, or 963 and nine digits) is
-- turned into the local form; other digits are matched as typed, inside the stored phone's local form or from the
-- start of the number as stored, so «963 456» finds «0999 963 456» and «9639999» finds «+963 999 963 456», but «3999»
-- does not join the country code to the number. Invisible direction marks a pasted number carries are dropped (the
-- joiners a name may hold are kept), and «# 33» is the order number.
create function public.captain_carrier_orders(p_filters jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); f jsonb := coalesce(p_filters, '{}'::jsonb);
  st text := coalesce(nullif(f->>'state', ''), 'all'); co uuid := nullif(f->>'company', '')::uuid;
  q text := lower(btrim(regexp_replace(coalesce(f->>'search', ''), '[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]', '', 'g'))); qn text; off integer := greatest(coalesce((f->>'offset')::integer, 0), 0);
  qp text; qd text; total bigint; rows jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if st not in ('due','in_flight','returning','received','all') then raise exception 'حالة غير صالحة'; end if;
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
  picked as (select * from base where st = 'all' or cs = st)
  select (select count(*) from picked),
    coalesce((select jsonb_agg(x.j order by x.k1 desc, x.k2 desc) from (
      select jsonb_build_object('id', p.id, 'order_no', p.order_no, 'customer_name', p.customer_name, 'customer_phone', p.customer_phone,
        'status', p.status, 'stage', p.shipping_stage, 'state', p.cs, 'waybill_no', p.waybill_no,
        'company_id', p.shipping_company_id, 'company_name', sc.name,
        'tracking_url', case when sc.tracking_url is not null and p.waybill_no is not null then replace(sc.tracking_url, '{waybill}', p.waybill_no) end,
        'province', pr.name, 'area', ar.name, 'total', p.total, 'items_total', p.items_total, 'owed_amount', p.owed_amount,
        'cod_amount', case when p.cs = 'returning' then 0
          when p.cs in ('in_flight','awaiting') then case when p.payment_method = 'shamcash_prepaid' then 0 else p.total end else p.cod_amount end,
        'expected_fee', naturecare_private.shipping_expected_fee(p.id), 'payment_method', p.payment_method,
        'handed_at', p.shipping_handed_at, 'delivered_at', p.delivered_at, 'created_at', p.created_at,
        'overdue', p.cs = 'due' and p.delivered_at < now() - make_interval(days => sc.remit_days),
        'payment', (select jsonb_build_object('id', cp.id, 'payment_no', cp.payment_no, 'received_on', cp.received_on, 'fee', i.fee)
          from public.captain_carrier_payment_items i join public.captain_carrier_payments cp on cp.id = i.payment_id where i.order_id = p.id)) j,
        coalesce(p.delivered_at, p.shipping_handed_at, p.created_at) k1, p.order_no k2
      from picked p join public.shipping_companies sc on sc.id = p.shipping_company_id
        left join public.delivery_provinces pr on pr.id = p.province_id left join public.delivery_areas ar on ar.id = p.area_id
      order by coalesce(p.delivered_at, p.shipping_handed_at, p.created_at) desc, p.order_no desc limit 30 offset off) x), '[]'::jsonb)
  into total, rows;
  return jsonb_build_object('total', total, 'offset', off, 'rows', rows);
end $$;

revoke all on function public.captain_carrier_orders(jsonb) from public, anon;
grant execute on function public.captain_carrier_orders(jsonb) to authenticated;

-- One payment the captain received from a company: the orders it pays, each with the fee the company kept (left empty:
-- the order's collection fee). Each order is paid once; the same request again returns the same payment.
create function public.captain_record_carrier_payment(p_request uuid, p_company uuid, p_received_on date, p_received numeric,
  p_items jsonb, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); s public.captain_carrier_payments; it record; o public.orders; fee numeric; pid uuid;
  gross numeric := 0; fees numeric := 0; n text := nullif(btrim(coalesce(p_note, '')), ''); cs text;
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
    cs := naturecare_private.carrier_order_state(o);
    if cs = 'received' then raise exception 'الطلب % مقبوض من قبل', o.order_no; end if;
    if cs <> 'due' then raise exception 'الطلب % لم يُسلَّم للزبون بمبلغ تحصّله الشركة', o.order_no; end if;
    fee := coalesce(it.f, naturecare_private.shipping_expected_fee(o.id), 0);
    if fee < 0 or fee <> round(fee, 2) or fee > o.cod_amount then raise exception 'رسوم الطلب % غير صالحة', o.order_no; end if;
    insert into public.captain_carrier_payment_items(payment_id, order_id, cod_amount, fee) values (pid, o.id, o.cod_amount, fee);
    gross := gross + o.cod_amount; fees := fees + fee;
  end loop;
  update public.captain_carrier_payments set gross_amount = gross, fees_total = fees, expected_net = gross - fees,
    difference = p_received - (gross - fees) where id = pid;
  return naturecare_private.carrier_payment_json(pid);
end $$;

create function public.captain_carrier_payments(p_company uuid default null, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id();
begin
  if me is null then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('rows', coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select p.id, p.payment_no, p.company_id, c.name company_name, p.received_on, p.received_amount, p.gross_amount, p.fees_total,
      p.expected_net, p.difference, p.note, p.created_at, p.voided_at, p.void_reason,
      case when p.voided_at is null then (select count(*) from public.captain_carrier_payment_items i where i.payment_id = p.id)
        else jsonb_array_length(coalesce(p.voided_items, '[]'::jsonb)) end orders
    from public.captain_carrier_payments p join public.shipping_companies c on c.id = p.company_id
    where p.captain_id = me and (p_company is null or p.company_id = p_company)
    order by p.created_at desc limit 50 offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end $$;

create function public.captain_carrier_payment(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_captain_id() is null then raise exception 'غير مسموح'; end if;
  if not exists(select 1 from public.captain_carrier_payments where id = p_id and captain_id = public.my_captain_id()) then
    raise exception 'الدفعة غير موجودة'; end if;
  return naturecare_private.carrier_payment_json(p_id);
end $$;

revoke all on function public.captain_record_carrier_payment(uuid, uuid, date, numeric, jsonb, text) from public, anon;
grant execute on function public.captain_record_carrier_payment(uuid, uuid, date, numeric, jsonb, text) to authenticated;

revoke all on function public.captain_carrier_payments(uuid, integer) from public, anon;
grant execute on function public.captain_carrier_payments(uuid, integer) to authenticated;

revoke all on function public.captain_carrier_payment(uuid) from public, anon;
grant execute on function public.captain_carrier_payment(uuid) to authenticated;

-- A payment recorded by mistake: kept with its reason and its orders, which become unpaid again.
create function public.captain_void_carrier_payment(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); p public.captain_carrier_payments; r text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select * into p from public.captain_carrier_payments where id = p_id and captain_id = me for update;
  if p.id is null then raise exception 'الدفعة غير موجودة'; end if;
  -- The same void again (a reply that never arrived) answers with the voided payment.
  if p.voided_at is not null and p.void_reason = r then return naturecare_private.carrier_payment_json(p_id); end if;
  if p.voided_at is not null then raise exception 'الدفعة أُلغيت من قبل'; end if;
  if r is null then raise exception 'اكتب سبب إلغاء الدفعة'; end if;
  if length(r) > 300 then raise exception 'السبب أطول من 300 حرف'; end if;
  update public.captain_carrier_payments set voided_items = naturecare_private.carrier_payment_json(p_id)->'items',
    voided_at = now(), void_reason = r where id = p_id;
  delete from public.captain_carrier_payment_items where payment_id = p_id;
  return naturecare_private.carrier_payment_json(p_id);
end $$;

revoke all on function public.captain_void_carrier_payment(uuid, text) from public, anon;
grant execute on function public.captain_void_carrier_payment(uuid, text) to authenticated;

-- 7) The administration: no company settlements; the captains' shipping balances instead --------------------------
drop function public.admin_record_carrier_settlement(uuid, uuid, date, numeric, jsonb, text);
drop function public.admin_write_off_shipping_order(uuid, text);

create or replace function public.admin_shipping_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'companies', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'active', c.active, 'tracking_url', c.tracking_url,
        'remit_days', c.remit_days, 'cod_fee_percent', c.cod_fee_percent, 'cod_fee_flat', c.cod_fee_flat,
        'return_loss_bearer', c.return_loss_bearer, 'notes', c.notes,
        'areas', (select count(*) from public.delivery_areas a where a.shipping_company_id = c.id),
        'in_flight', (select count(*) from public.orders o where o.shipping_company_id = c.id and o.status = 'in_delivery'),
        'delivered', (select count(*) from public.orders o where o.shipping_company_id = c.id and o.shipping_stage = 'delivered_by_carrier'))
        order by c.active desc, c.name) from public.shipping_companies c), '[]'::jsonb),
    'officers', coalesce((select jsonb_agg(x order by x.name) from (
        select cp.id captain_id, cp.name, naturecare_private.custody_scope_balance(cp.id, 'shipping') shipping_balance,
          (select count(*) from public.orders o where o.captain_id = cp.id and o.fulfillment_type = 'shipping' and o.shipping_stage = 'delivered_by_carrier') delivered,
          (select count(*) from public.orders o where o.captain_id = cp.id and o.fulfillment_type = 'shipping' and o.status = 'in_delivery') in_flight,
          (select max(o.delivered_at) from public.orders o where o.captain_id = cp.id and o.fulfillment_type = 'shipping' and o.status = 'delivered') last_delivered
        from public.captains cp where naturecare_private.is_shipping_officer(cp.id)) x), '[]'::jsonb),
    'legacy_settlements', (select count(*) from public.carrier_settlements),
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

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.admin_shipping_orders(jsonb)'::regprocedure);
  n := replace(d, 'o.cod_state, o.cod_amount, o.items_total,', 'o.cod_state, o.cod_amount, o.owed_amount, o.items_total,');
  if n = d then raise exception 'admin_shipping_orders: column list not found'; end if;
  execute n;
end $$;

-- The assistant reads who owes a delivered shipping order's price from what the order carries: owed by its captain,
-- prepaid (nothing to collect), or settled with the company before this change.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.admin_ai_order_snapshot(text,boolean)'::regprocedure);
  n := replace(d, '''amount'', o.cod_amount, ''currency''', '''amount'', o.cod_amount, ''owed'', o.owed_amount, ''currency''');
  if n = d then raise exception 'admin_ai_order_snapshot: shipping payment not found'; end if;
  execute n;
end $$;


-- 8) Partial returns (20261205140000_order_partial_returns) on a shipping order follow the captain -----------------
-- That change was written when the company owed NatureCare. Now the price of a delivered shipping order sits on the
-- shipping captain's balance, so a return lowers what he owes by the pieces' share, like a delivery order (the custody
-- trigger writes the correction on his shipping balance). While the company has not paid him for the order, it
-- collects less too: it refunds the customer and pays him less (cod_reduction). Once it has paid him, he refunds the
-- customer and settles that with the company himself. A prepaid order, or one the administration settled before this
-- change, owes nothing: NatureCare refunds. A parcel returned in part while the company still owed it (before this
-- change, or in a snapshot restored from then) lowered nothing on him, and moved onto him for the kept pieces only
-- (shipping_restore_repair): its next return takes its share over the kept pieces. Only these rules differ from the
-- function it replaces.
create or replace function naturecare_private.order_return_compute(o public.orders,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare packet jsonb; entry record; gross numeric; picked numeric; all_back boolean; refund numeric; prev_owed numeric;
 original numeric; list_basis boolean; basis_gross numeric; basis_picked numeric; owed_red numeric:=0; cod_red numeric:=0;
 posted boolean; shares jsonb; pts bigint; wh uuid; folded boolean; kept_gross numeric; kept_list numeric;
begin
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'اختر منتجات المرتجع وكمياتها'; end if;
 select jsonb_agg(value order by value->>'item_id') into packet from jsonb_array_elements(p_items);
 if (select count(distinct value->>'item_id') from jsonb_array_elements(packet))<>jsonb_array_length(packet) then raise exception 'لا تكرر بند المرتجع'; end if;
 for entry in select * from jsonb_to_recordset(packet) as x(item_id text,qty numeric) loop
  if entry.qty is null or entry.qty<>trunc(entry.qty) or entry.qty<1 or entry.qty>10000 then raise exception 'كمية المرتجع يجب أن تكون عدداً صحيحاً موجباً'; end if;
  if entry.item_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or not exists(select 1 from public.order_items i
   where i.id=entry.item_id::uuid and i.order_id=o.id and entry.qty<=i.qty-i.wallet_returned_qty) then
   raise exception 'كمية المرتجع تتجاوز المتبقي أو البند لا يتبع الطلب'; end if;
 end loop;
 select sum(i.qty*i.unit_price),sum(coalesce(k.qty,0)*i.unit_price),bool_and(i.wallet_returned_qty+coalesce(k.qty,0)=i.qty),
  sum(i.qty*i.list_price),sum(coalesce(k.qty,0)*i.list_price)
 into gross,picked,all_back,basis_gross,basis_picked
 from public.order_items i left join naturecare_private.order_return_pick(packet) k on k.item_id=i.id where i.order_id=o.id;
 refund:=case when all_back then o.items_total-o.wallet_refunded_total when gross>0 then round(picked*o.items_total/gross,2) else 0 end;
 refund:=greatest(0,least(refund,o.items_total-o.wallet_refunded_total));
 if coalesce(o.owed_amount,0)>0 then
  select coalesce(sum(r.owed_reduction),0),coalesce(bool_or(r.owed_reduction=0 and r.cod_reduction>0),false) into prev_owed,folded
  from naturecare_private.order_returns r where r.order_id=o.id;
  folded:=folded and o.fulfillment_type='shipping';
  if folded then
   select sum((i.qty-i.wallet_returned_qty)*i.unit_price),sum((i.qty-i.wallet_returned_qty)*i.list_price) into kept_gross,kept_list
   from public.order_items i where i.order_id=o.id;
   original:=o.owed_amount;
   list_basis:=o.list_total<>o.items_total and basis_gross>0 and o.owed_amount=round(o.list_total*kept_list/basis_gross,2);
   if list_basis then basis_gross:=kept_list; else basis_gross:=kept_gross;basis_picked:=picked; end if;
  else
   original:=o.owed_amount+prev_owed;
   list_basis:=o.order_source='captain_sale' or (original=o.list_total and o.list_total<>o.items_total);
   if not list_basis then basis_gross:=gross;basis_picked:=picked; end if;
  end if;
  owed_red:=case when all_back then o.owed_amount when basis_gross>0 then round(basis_picked*original/basis_gross,2) else 0 end;
  owed_red:=greatest(0,least(owed_red,o.owed_amount));
 end if;
 if o.fulfillment_type='shipping' and (o.cod_state='due_from_carrier' or naturecare_private.carrier_order_state(o)='due') then
  cod_red:=greatest(0,least(refund,coalesce(o.cod_amount,0))); end if;
 posted:=exists(select 1 from naturecare_private.ledger_entries e where e.order_id=o.id and e.kind='order_profit');
 select coalesce(jsonb_agg(jsonb_build_object('user_id',z.user_id,'role',z.role,'name',naturecare_private.person_name(z.user_id),'amount',z.amount)
  order by z.role,z.user_id),'[]'::jsonb) into shares from (
  select y.user_id,y.role,case when all_back and posted then coalesce((select sum(e.amount) from naturecare_private.ledger_entries e
    where e.order_id=o.id and e.user_id=y.user_id and e.role=y.role and e.kind in ('order_profit','order_return')),0)
   else round(sum(y.amount),2) end amount
  from (
   select m.auth_user_id user_id,'marketer' role,k.qty*s.marketer_profit amount from naturecare_private.order_return_pick(packet) k
    join public.order_price_snapshots s on s.item_id=k.item_id join public.marketer_memberships m on m.id=s.membership_id
   union all select s.supervisor_auth_id,'supervisor',k.qty*(s.marketer_price-s.admin_price) from naturecare_private.order_return_pick(packet) k join public.order_price_snapshots s on s.item_id=k.item_id
   union all select s.manager_auth_id,'manager',k.qty*s.manager_share from naturecare_private.order_return_pick(packet) k join public.order_price_snapshots s on s.item_id=k.item_id
   union all select s.deputy_auth_id,'deputy',k.qty*s.deputy_share from naturecare_private.order_return_pick(packet) k join public.order_price_snapshots s on s.item_id=k.item_id
  ) y where y.user_id is not null group by y.user_id,y.role) z where round(z.amount,2)<>0;
 select coalesce(sum(k.qty::bigint*c.marketer_points),0) into pts from naturecare_private.order_return_pick(packet) k join public.order_item_capital c on c.item_id=k.item_id;
 if not exists(select 1 from naturecare_private.marketer_point_lots l where l.order_id=o.id and l.reversed_at is null) then pts:=0; end if;
 wh:=coalesce((select m.warehouse_id from public.stock_movements m where m.order_id=o.id and m.kind='sale' and m.qty<0 order by m.created_at,m.id limit 1),
  o.fulfillment_warehouse_id,(select c.warehouse_id from public.captains c where c.id=o.captain_id));
 return jsonb_build_object('items',(select jsonb_agg(jsonb_build_object('item_id',i.id,'name',coalesce(s.product_name,p.name),'qty',k.qty,'unit_price',i.unit_price) order by i.id)
   from naturecare_private.order_return_pick(packet) k join public.order_items i on i.id=k.item_id join public.products p on p.id=i.product_id
   left join public.order_price_snapshots s on s.item_id=i.id),
  'refund',refund,'owed_reduction',owed_red,'cod_reduction',cod_red,'customer_refund_by',case
   when o.fulfillment_type='shipping' and cod_red>0 then 'carrier' when owed_red>0 then 'captain' else 'naturecare' end,
  'shares',shares,'shares_posted',posted,'points',pts,'warehouse_id',wh,
  'warehouse',(select w.name from public.warehouses w where w.id=wh),'all_returned',all_back,
  'delivery_fee_kept',o.delivery_fee);
end $$;
revoke all on function naturecare_private.order_return_compute(public.orders, jsonb) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
