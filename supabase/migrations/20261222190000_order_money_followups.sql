-- Follow-ups to «طلباتي» and the console's reconciliation of one order (20261222120000, 20261222121000;
-- docs/customer-app-plan.ar.md, phase 4):
--   1. The receipt names the collection fee of a cash shipping order, so its amounts add up to the total
--      (items − discount + area + door + collection − delivery discount = total), and its lines no longer carry the
--      console's list price.
--   2. A full return through the console's older path (return_order) marks no piece and refunds nothing on the order.
--      Such an order now reads, for the customer and the console alike, as every piece back and what a full return
--      through the receipts refunds (items − discount, order_return_compute); she never reads «returned in full» with
--      0 returned.
--   3. The reconciliation reads each share as the ledger credits it (order_share_participants, or a purchase from the
--      seller's balance by its own lines), counts exchange profit as earned and shows the seller's part of an exchange
--      wage apart, takes what the captain owes from his custody, shows the exchange's cash, wage and points apart, and
--      for a shipping order the collection fee and what the shipping company collects and keeps.
--   4. A delivery window counts only if it was set (created or changed) or moved to a new captain with the order
--      (transferred, A16) at or after the order's last change of status: a snooze or an outcome on the follow-up no
--      longer brings an older window back over a newer missed call, a reassignment keeps an agreed window, and the
--      card shows a window only when the stage is scheduled or postponed.
-- It only reads. To undo, in this order: re-run with create or replace the definitions of customer_order_stage,
-- customer_order_card and customer_order_view from 20261222120000 and of admin_order_reconciliation from 20261222121000
-- (they restore the four functions and no longer call the helpers), then drop the three helpers below
-- (order_returned_unmarked, order_customer_returned, customer_window_set_at). No begin/commit: the chain test (catalogue-sync-compat) runs every migration after 20261222100000 in
-- one transaction, and the apply wraps each in one.

-- Whether a returned order came back through the older full return: some piece is still not marked as returned.
create function naturecare_private.order_returned_unmarked(o public.orders)
returns boolean language sql stable security definer set search_path = '' as $$
  select o.status = 'returned' and exists (select 1 from public.order_items i
    where i.order_id = o.id and i.qty > coalesce(i.wallet_returned_qty, 0))
$$;

-- What came back to the customer: the refunds on the order, or, after the older full return, what a full return
-- through the receipts refunds: the refunds so far plus the pieces still unmarked, items − discount in all
-- (order_return_compute). The delivery and collection fees, and a waived delivery, stay as they were.
create function naturecare_private.order_customer_returned(o public.orders)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(o.wallet_refunded_total, 0) + case when naturecare_private.order_returned_unmarked(o)
    then greatest(0, o.items_total - coalesce(o.discount, 0) - coalesce(o.wallet_refunded_total, 0)) else 0 end
$$;

-- When the window of a postponement was last set: its creation, a change of the window, or its move to the order's
-- new captain (trg_followups_order writes 'transferred' when the console reassigns the order or a handoff is
-- accepted, which also moves status_at). A snooze or an outcome touches the follow-up but moves no window.
create function naturecare_private.customer_window_set_at(f naturecare_private.order_followups)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select max(e.at) from naturecare_private.order_followup_events e
  where e.order_id = f.order_id and e.followup_id = f.id and e.kind in ('created','changed','transferred')
$$;

-- The stage a customer reads now. The newest event rules: a window set after the last change of status, or that status.
create or replace function naturecare_private.customer_order_stage(o public.orders)
returns text language plpgsql stable security definer set search_path = '' as $$
declare f naturecare_private.order_followups;
begin
  if o.status = 'cancelled' then return 'cancelled'; end if;
  if o.status = 'returned' then return 'returned'; end if;
  if o.status = 'delivered' then return 'delivered'; end if;
  if o.fulfillment_type = 'shipping' and o.shipping_stage is not null then
    return case o.shipping_stage
      when 'handed_to_carrier' then 'ship_moving' when 'in_transit' then 'ship_moving' when 'arrived' then 'ship_branch'
      when 'delivery_failed' then 'ship_failed' when 'delivered_by_carrier' then 'delivered'
      when 'return_started' then 'returning' when 'return_received' then 'returned' else 'ship_waiting' end;
  end if;
  f := naturecare_private.customer_order_window(o.id);
  if f.id is not null and naturecare_private.customer_window_set_at(f) >= coalesce(o.status_at, o.created_at) then
    return case when f.confirmed then 'scheduled' else 'postponed' end;
  end if;
  return case
    when o.status = 'new' or o.captain_id is null then 'awaiting_captain'
    when o.status = 'assigned' then 'preparing'
    when o.status = 'in_delivery' then 'on_the_way'
    when o.status = 'no_answer' then 'missed_call'
    when o.status = 'closed' then 'phone_off'
    else 'in_progress' end;
end $$;

-- One order as the list shows it. The window only with the stage that shows it; the net after every return.
create or replace function naturecare_private.customer_order_card(o public.orders)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare stage text := naturecare_private.customer_order_stage(o); tab text := naturecare_private.customer_order_tab(o.status);
  f naturecare_private.order_followups; summary jsonb; refunded numeric := naturecare_private.order_customer_returned(o);
begin
  if stage in ('scheduled','postponed') then f := naturecare_private.customer_order_window(o.id); end if;
  select pg_catalog.jsonb_build_object('pieces', coalesce(sum(i.qty), 0)::integer, 'lines', count(*)::integer,
      'names', coalesce(pg_catalog.jsonb_agg(p.name order by i.qty desc, p.name) filter (where p.id is not null), '[]'::jsonb))
    into summary from public.order_items i left join public.products p on p.id = i.product_id where i.order_id = o.id;
  return pg_catalog.jsonb_build_object('id', o.id, 'order_no', o.order_no, 'created_at', o.created_at,
    'stage', stage, 'stage_label', naturecare_private.customer_stage_label(stage), 'tab', tab,
    'revision', o.tracking_revision, 'updated_at', coalesce(o.tracking_updated_at, o.status_at, o.created_at),
    'total', o.total, 'net', o.total - refunded,
    'returns', case when o.status = 'returned' then 'full' when refunded > 0 then 'partial' else 'none' end,
    'partly_returned', o.status = 'delivered' and refunded > 0,
    'appointment', case when f.id is not null then pg_catalog.jsonb_build_object(
      'kind', case when f.confirmed then 'confirmed' else 'proposed' end, 'from', f.deliver_from, 'to', f.deliver_to) end,
    'summary', summary);
end $$;

-- One of her orders in full: what the order screen, the tracking and the receipt read.
create or replace function public.customer_order_view(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required(); o public.orders; who public.customer_order_contacts;
  store text; lines jsonb; timeline jsonb; courier jsonb; shipping boolean; whole boolean; refunded numeric;
begin
  if p_order is null then raise exception 'ORDER' using errcode = '22023', detail = 'رقم الطلب مطلوب.'; end if;
  select * into o from public.orders where id = p_order and customer_account_id = me and entry_channel = 'customer';
  if o.id is null then return '{"status":"not_found"}'::jsonb; end if;
  shipping := o.fulfillment_type = 'shipping';
  whole := naturecare_private.order_returned_unmarked(o);
  refunded := naturecare_private.order_customer_returned(o);
  select * into who from public.customer_order_contacts where order_id = o.id;
  select s.display_name into store from public.customer_quotes q join public.seller_stores s on s.id = q.store_id
    where q.id = who.quote_id;
  -- Her captain now, while the order is on its way to her: never one the order was taken from.
  if naturecare_private.customer_order_tab(o.status) = 'active' and o.captain_id is not null and o.status <> 'new' then
    select pg_catalog.jsonb_build_object('name', c.name, 'phone', c.phone) into courier
      from public.captains c where c.id = o.captain_id;
  end if;

  -- After the older full return every piece is back, though no line says so.
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('product_id', i.product_id, 'name', p.name,
      'image', (select coalesce(v.thumb_url, v.url) from public.product_media v where v.product_id = i.product_id
        and v.kind = 'image' order by (v.role = 'card') desc, v.position, v.id limit 1),
      'qty', i.qty, 'returned_qty', case when whole then i.qty else coalesce(i.wallet_returned_qty, 0) end,
      'unit_price', i.unit_price, 'line_total', i.qty * i.unit_price, 'free', i.unit_price = 0)
      order by p.name, i.id), '[]'::jsonb)
    into lines from public.order_items i left join public.products p on p.id = i.product_id where i.order_id = o.id;

  -- The public steps: placed, then each change of stage, with no note, actor or internal status. The creation's own
  -- event shares the order's time and stays out.
  with steps as (
    select o.created_at at, '00000000-0000-0000-0000-000000000000'::uuid k, 'placed'::text stage
    union all
    select e.created_at, e.id, naturecare_private.customer_event_stage(e.status, shipping)
    from public.order_events e where e.order_id = o.id and e.created_at > o.created_at
      and e.status in ('new','assigned','in_delivery','no_answer','closed','other','delivered','cancelled','returned')
  ), ordered as (
    select at, k, stage, lag(stage) over (order by at, k) prev from steps
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('stage', stage, 'at', at,
      'label', naturecare_private.customer_stage_label(stage)) order by at, k), '[]'::jsonb)
    into timeline from ordered where prev is distinct from stage;

  return pg_catalog.jsonb_build_object('status', 'ok', 'order', naturecare_private.customer_order_card(o)
    || pg_catalog.jsonb_build_object(
      'seller', pg_catalog.jsonb_build_object('name', store),
      'courier', courier,
      'recipient', pg_catalog.jsonb_build_object('name', o.customer_name, 'phone', o.customer_phone,
        'contact_phone', who.contact_phone),
      'delivery', pg_catalog.jsonb_build_object('mode', o.delivery_mode,
        'kind', case when shipping then 'shipping' else 'delivery' end,
        'address', o.customer_address, 'door_address', o.door_address,
        'shipping_stage', case when shipping then o.shipping_stage end),
      'payment', pg_catalog.jsonb_build_object('method', o.payment_method,
        'method_label', naturecare_private.method_label(o.payment_method, shipping)),
      'money', pg_catalog.jsonb_build_object('items_total', o.items_total, 'discount', coalesce(o.discount, 0),
        'area_fee', o.delivery_fee - o.door_fee, 'door_fee', o.door_fee, 'collection_fee', coalesce(o.collection_fee, 0),
        'delivery_discount', coalesce(o.delivery_discount, 0),
        'total', o.total, 'returned', refunded, 'net', o.total - refunded),
      'lines', lines, 'timeline', timeline, 'delivered_at', o.delivered_at));
end $$;

-- One order across the roles. `balanced` says whether the figures agree with each other:
--   - each share's net (earned on the delivery and by exchanges, less what returns reversed) is what the ledger owes
--     that person for the pieces kept (order_share_participants, or the lines of a purchase from the seller's balance);
--     the seller's part of an exchange wage is charged apart (`fees`) and stays out of this equality;
--   - the points kept are the points of the pieces kept, moved by exchanges;
--   - for a delivery order collected in cash, the customer's net is what the captain owes plus the delivery fee.
--     A shipping order is left out: the shipping company collects the total and keeps the fees, and what the captain
--     owes follows the console's price mode, so the two are shown (`carrier`, `captain`) but not equated.
create or replace function public.admin_order_reconciliation(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; pieces jsonb; shares jsonb; points jsonb; collected numeric; given_back numeric;
  fee_total numeric; balanced boolean; sold boolean; paid numeric; refunded numeric; whole boolean; shipping boolean;
  personal boolean; credited boolean; swaps integer; moved integer; swap_cash numeric; swap_fee numeric;
  seller_fee numeric;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order;
  if o.id is null then raise exception 'ORDER' using errcode = '22023', detail = 'الطلب غير موجود.'; end if;
  -- Nothing is paid, sold or earned before the delivery: a cancelled or open order reads zero.
  sold := o.status in ('delivered','returned');
  whole := naturecare_private.order_returned_unmarked(o);
  shipping := o.fulfillment_type = 'shipping';
  personal := o.order_source = 'personal_wallet';
  paid := case when sold then o.total else 0 end;
  refunded := case when sold then naturecare_private.order_customer_returned(o) else 0 end;
  -- The shares are credited at the delivery; a shipping order's once its amount is on the captain.
  credited := sold and not whole and (not shipping or o.cod_state = 'settled');

  select pg_catalog.jsonb_build_object('sold', coalesce(sum(i.qty) filter (where sold), 0)::integer,
      'returned', coalesce(sum(case when whole then i.qty else coalesce(i.wallet_returned_qty, 0) end) filter (where sold), 0)::integer,
      'kept', coalesce(sum(case when whole then 0 else i.qty - coalesce(i.wallet_returned_qty, 0) end) filter (where sold), 0)::integer)
    into pieces from public.order_items i where i.order_id = o.id;

  -- The exchanges settled on the order: how many, the points they moved, and the captain's cash and wage for them.
  select count(*)::integer, coalesce(sum((r.terms ->> 'points_delta')::bigint), 0)::integer
    into swaps, moved from naturecare_private.exchange_receipts r where r.order_id = o.id;
  if o.membership_id is null then moved := 0; end if;
  select coalesce(sum(e.amount) filter (where e.kind = 'exchange_cash'), 0),
      -coalesce(sum(e.amount) filter (where e.kind = 'exchange_fee'), 0)
    into swap_cash, swap_fee
    from naturecare_private.custody_entries e join naturecare_private.exchange_receipts r on r.exchange_id = e.exchange_id
    where r.order_id = o.id and e.kind in ('exchange_cash','exchange_fee');

  -- The seller's points: earned on the delivery as the order's lines fixed them, moved by exchanges, what the lot still
  -- holds, and what the pieces kept should hold.
  select pg_catalog.jsonb_build_object('earned', e.earned, 'reversed', e.earned + moved - k.kept, 'kept', k.kept,
      'due', e.due + case when e.due_any then moved else 0 end)
    into points
    from (select coalesce(sum(i.qty * c.marketer_points) filter (where lot.order_id is not null), 0)::integer earned,
        coalesce(sum((i.qty - coalesce(i.wallet_returned_qty, 0)) * c.marketer_points)
          filter (where sold and not whole and o.membership_id is not null), 0)::integer due,
        sold and not whole and o.membership_id is not null due_any
      from public.order_items i join public.order_item_capital c on c.item_id = i.id
      left join lateral (select l.order_id from naturecare_private.marketer_point_lots l where l.order_id = o.id limit 1) lot on true
      where i.order_id = o.id) e
    cross join (select coalesce(sum(l.earned) filter (where l.reversed_at is null), 0)::integer kept
      from naturecare_private.marketer_point_lots l where l.order_id = o.id) k;

  -- Each role's share as the ledger holds it, and what the ledger owes it for the pieces kept.
  with ledger as (
    select l.role, l.user_id, count(*)::integer entries,
      coalesce(sum(l.amount) filter (where l.kind in ('order_profit','exchange_profit')), 0) earned,
      -coalesce(sum(l.amount) filter (where l.kind = 'order_return'), 0) reversed,
      -coalesce(sum(l.amount) filter (where l.kind = 'exchange_fee'), 0) fees
    from naturecare_private.ledger_entries l
    where l.order_id = o.id and l.kind in ('order_profit','exchange_profit','order_return','exchange_fee')
    group by l.role, l.user_id
  ), due as (
    select p.role, p.user_id who, round(p.amount, 2) amount
    from naturecare_private.order_share_participants(o.id) p where credited and not personal
    union all
    select s ->> 'role', (s ->> 'user_id')::uuid, round(sum((s ->> 'amount')::numeric * (i.qty - coalesce(i.wallet_returned_qty, 0))), 2)
    from public.order_items i join naturecare_private.personal_order_lines l on l.item_id = i.id
      cross join lateral pg_catalog.jsonb_array_elements(l.shares) s
    where i.order_id = o.id and credited and personal group by 1, 2
  ), side as (
    select coalesce(l.role, d.role) role, coalesce(l.user_id, d.who) user_id, coalesce(l.entries, 0) entries,
      coalesce(l.earned, 0) earned, coalesce(l.reversed, 0) reversed, coalesce(l.fees, 0) fees, coalesce(d.amount, 0) due
    from ledger l full join due d on d.role = l.role and d.who = l.user_id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('role', role, 'user', user_id, 'entries', entries,
      'earned', earned, 'reversed', reversed, 'net', earned - reversed, 'fees', fees, 'due', due)
      order by pg_catalog.array_position(array['marketer','supervisor_sale','supervisor','team_deputy','manager','deputy'], role),
        role, user_id), '[]'::jsonb),
    coalesce(bool_and(earned - reversed = due), true), coalesce(sum(fees), 0)
    into shares, balanced, seller_fee from side where earned <> 0 or reversed <> 0 or fees <> 0 or due <> 0;

  -- What the captain owes for the order, from his custody: collected, less what returns gave back.
  select coalesce(sum(e.amount) filter (where e.kind = 'collection'), 0),
      -coalesce(sum(e.amount) filter (where e.kind in ('collection_adjust','collection_reversal')), 0)
    into collected, given_back from naturecare_private.custody_entries e where e.order_id = o.id;

  fee_total := o.delivery_fee + coalesce(o.collection_fee, 0);
  balanced := balanced and (points ->> 'kept')::integer = (points ->> 'due')::integer
    and (not sold or shipping or personal or o.payment_method is distinct from 'cash'
      or paid - refunded = collected - given_back + fee_total);

  return pg_catalog.jsonb_build_object('order_no', o.order_no, 'status', o.status, 'channel', o.entry_channel,
    'customer', pg_catalog.jsonb_build_object('paid', paid, 'returned', refunded, 'net', paid - refunded),
    'points', points,
    'fees', pg_catalog.jsonb_build_object('area', o.delivery_fee - o.door_fee, 'door', o.door_fee, 'total', fee_total)
      || case when shipping then pg_catalog.jsonb_build_object('collection', coalesce(o.collection_fee, 0)) else '{}'::jsonb end,
    'carrier', case when shipping then pg_catalog.jsonb_build_object('collects', case when sold then coalesce(o.cod_amount, 0) else 0 end,
      'keeps', case when sold then fee_total else 0 end, 'state', o.cod_state) end,
    'captain', pg_catalog.jsonb_build_object('collected', collected, 'returned', given_back, 'owes', collected - given_back),
    'exchange', pg_catalog.jsonb_build_object('count', swaps, 'cash', swap_cash, 'fee', swap_fee, 'seller_fee', seller_fee,
      'points', moved),
    'pieces', pieces,
    'shares', shares, 'balanced', balanced);
end $$;

revoke all on function naturecare_private.order_returned_unmarked(public.orders),
  naturecare_private.order_customer_returned(public.orders),
  naturecare_private.customer_window_set_at(naturecare_private.order_followups),
  naturecare_private.customer_order_stage(public.orders), naturecare_private.customer_order_card(public.orders)
  from public, anon, authenticated;
revoke all on function public.customer_order_view(uuid), public.admin_order_reconciliation(uuid)
  from public, anon, authenticated;
grant execute on function public.customer_order_view(uuid), public.admin_order_reconciliation(uuid)
  to authenticated, service_role;

notify pgrst, 'reload schema';
