-- The independent feature migrations replace this constraint; the combined schema accepts both families.
alter table naturecare_private.custody_entries drop constraint custody_entries_kind_check;
alter table naturecare_private.custody_entries add constraint custody_entries_kind_check check(kind in
 ('collection','collection_reversal','collection_adjust','admin_payment','pickup_payout','payment_reversal',
  'wallet_delivery_fee','peer_in','peer_out','peer_reverse_in','peer_reverse_out'));

-- Reconcile wallet fees and peer transfers after loading both independent feature chains.
-- Keep the existing immutable migrations and private helper permissions.

create or replace function naturecare_private.custody_title(p_kind text) returns text
language sql immutable set search_path='' as $$
 select case p_kind when 'collection' then 'تحصيل طلب' when 'collection_reversal' then 'عكس تحصيل'
 when 'collection_adjust' then 'تصحيح تحصيل' when 'admin_payment' then 'تسديد للإدارة' when 'pickup_payout' then 'صرف طلب قبض'
 when 'wallet_delivery_fee' then 'أجرة توصيل طلب مدفوع من الرصيد' when 'payment_reversal' then 'إلغاء دفعة' when 'peer_in' then 'عهدة واردة من كابتن' when 'peer_out' then 'عهدة محوّلة لكابتن'
 when 'peer_reverse_in' then 'عكس عهدة صادرة' when 'peer_reverse_out' then 'عكس عهدة واردة' else p_kind end
$$;

create or replace function public.captain_account_overview(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.my_captain_id(); d1 date := coalesce(p_from, naturecare_private.today());
  d2 date := coalesce(p_to, p_from, naturecare_private.today()); t1 timestamptz; t2 timestamptz; result jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if d2 < d1 or d2 - d1 > 400 then raise exception 'اختر فترة صحيحة لا تتجاوز سنة'; end if;
  t1 := naturecare_private.day_start(d1); t2 := naturecare_private.day_start(d2 + 1);
  with r as (select * from naturecare_private.custody_rows(me)),
  p as (select * from r where at >= t1 and at < t2)
  select jsonb_build_object(
    'currency', naturecare_private.currency_label(),
    'balance', naturecare_private.custody_balance(me),
    'as_of', now(), 'from', d1, 'to', d2,
    'opening', naturecare_private.custody_balance(me, t1),
    'closing', naturecare_private.custody_balance(me, t2),
    'flow', jsonb_build_object('count', (select count(*) from p),
      'in', coalesce((select sum(amount) from p where amount > 0), 0),
      'out', coalesce((select -sum(amount) from p where amount < 0), 0),
      'net', coalesce((select sum(amount) from p), 0)),
    'orders', (select jsonb_build_object('count', count(*), 'value', coalesce(sum(o.total), 0),
        'collected', coalesce(sum(naturecare_private.order_custody_value(o.owed_amount, o.items_total)), 0))
      from public.orders o where o.captain_id = me and o.status = 'delivered' and o.delivered_at >= t1 and o.delivered_at < t2),
    'pickups', (select jsonb_build_object('count', count(*), 'deducted', coalesce(sum(w.amount), 0),
        'net', coalesce(sum(w.amount - w.fee), 0), 'fees', coalesce(sum(w.fee), 0))
      from naturecare_private.withdrawals w where w.delivered_by_captain = me and w.status = 'paid'
        and w.decided_at >= t1 and w.decided_at < t2),
    'payments', (select jsonb_build_object('count', count(*), 'total', coalesce(-sum(amount), 0)) from p where kind = 'admin_payment'),
    'wages', jsonb_build_object(
      'delivery', (select coalesce(sum(amount),0) from public.captain_payments where captain_id=me and kind='wallet_fee' and created_at>=t1 and created_at<t2) + (select coalesce(sum(o.delivery_fee), 0) from public.orders o where o.captain_id = me and o.order_source <> 'personal_wallet' and o.status = 'delivered'
        and o.delivered_at >= t1 and o.delivered_at < t2),
      'pickup', (select coalesce(sum(w.fee), 0) from naturecare_private.withdrawals w where w.delivered_by_captain = me
        and w.status = 'paid' and w.decided_at >= t1 and w.decided_at < t2),
      'paid', null),
    'adjustments', (select jsonb_build_object('count', count(*), 'total', coalesce(sum(amount), 0)) from p
      where kind in ('collection_reversal','collection_adjust','payment_reversal','peer_reverse_in','peer_reverse_out')),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', g::date,
        'delivered', (select count(*) from public.orders o where o.captain_id = me and o.status = 'delivered'
          and o.delivered_at >= naturecare_private.day_start(g::date) and o.delivered_at < naturecare_private.day_start(g::date + 1)))
        order by g), '[]'::jsonb) from generate_series(greatest(d1, d2 - 6), d2, interval '1 day') g),
    'recent', (select coalesce(jsonb_agg(naturecare_private.custody_row_json(seq, at, kind, amount, currency, order_id, payment_id,
        withdrawal_id, note, source, balance_after) order by at desc, seq desc), '[]'::jsonb)
      from (select * from r order by at desc, seq desc limit 5) x),
    'backfilled_until', (select max(at) from r where source = 'backfill')
  ) into result;
  return result||jsonb_build_object('wallet_fees',(select coalesce(sum(amount),0) from public.captain_payments where captain_id=me and kind='wallet_fee' and created_at>=t1 and created_at<t2),
   'peer_reserved',naturecare_private.peer_reserved(me,null,naturecare_private.currency_label()),
   'peer_available',greatest(0,naturecare_private.peer_balance(me,naturecare_private.currency_label())-naturecare_private.peer_reserved(me,null,naturecare_private.currency_label())),
   'peer_in',(select coalesce(sum(amount),0) from naturecare_private.custody_entries where captain_id=me and at>=t1 and at<t2 and kind='peer_in'),
   'peer_out',(select coalesce(-sum(amount),0) from naturecare_private.custody_entries where captain_id=me and at>=t1 and at<t2 and kind='peer_out'));
end $$;

create or replace function naturecare_private.round_summary(p_captain uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  with e as (select * from naturecare_private.custody_entries where captain_id = p_captain and at >= p_from and at < p_to)
  select jsonb_build_object('captain', (select name from public.captains where id = p_captain), 'from', p_from, 'to', p_to,
    'currency', naturecare_private.currency_label(),
    'last_seq', (select max(seq) from naturecare_private.custody_entries where captain_id = p_captain and at < p_to),
    'delivered', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'customer', o.customer_name,
        'amount', naturecare_private.order_custody_value(o.owed_amount, o.items_total), 'at', o.delivered_at) order by o.delivered_at)
      from public.orders o where o.captain_id = p_captain and o.status = 'delivered' and o.delivered_at >= p_from and o.delivered_at < p_to), '[]'::jsonb),
    'postponed', coalesce((select jsonb_agg(jsonb_build_object('order_id', f.order_id, 'order_no', o.order_no, 'customer', o.customer_name,
        'deliver_from', f.deliver_from, 'deliver_to', f.deliver_to, 'confirmed', f.confirmed) order by f.deliver_from)
      from naturecare_private.order_followups f join public.orders o on o.id = f.order_id
      where f.captain_id = p_captain and f.kind = 'postpone' and f.status = 'open'), '[]'::jsonb),
    -- Parcels to hand back: orders that went out with this captain and were cancelled or returned in the period.
    'returns', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'customer', o.customer_name,
        'status', o.status, 'at', o.status_at, 'pieces', (select coalesce(sum(qty), 0) from public.order_items where order_id = o.id))
        order by o.status_at)
      from public.orders o where o.captain_id = p_captain and o.status in ('cancelled','returned') and o.status_at >= p_from
        and o.status_at < p_to and exists (select 1 from public.order_events v where v.order_id = o.id and v.status = 'in_delivery')), '[]'::jsonb),
    'pendingPeer',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'reference',case when t.kind='cash' then 'NC-CASH-' else 'NC-STOCK-' end||t.transfer_no,
      'kind',t.kind,'status',t.status,'amount',t.amount,'currency',t.currency,'direction',case when t.sender_id=p_captain then 'out' else 'in' end,
      'party',case when t.sender_id=p_captain then t.receiver_name else t.sender_name end)) from naturecare_private.peer_transfers t
      where p_captain in(t.sender_id,t.receiver_id) and t.status in('pending','disputed')),'[]'::jsonb),
    'money', jsonb_build_object(
      'wallet_fees',coalesce((select -sum(amount) from e where kind='wallet_delivery_fee'),0),
      'peer_in',coalesce((select sum(amount) from e where kind='peer_in'),0),
      'peer_out',coalesce((select -sum(amount) from e where kind='peer_out'),0),
      'opening', naturecare_private.custody_balance(p_captain, p_from),
      'collections', coalesce((select sum(amount) from e where kind = 'collection'), 0),
      'pickups', coalesce((select -sum(amount) from e where kind = 'pickup_payout'), 0),
      'payments', coalesce((select -sum(amount) from e where kind = 'admin_payment'), 0),
      'adjustments', coalesce((select sum(amount) from e where kind in ('collection_reversal','collection_adjust','payment_reversal','peer_reverse_in','peer_reverse_out')), 0),
      'closing', naturecare_private.custody_balance(p_captain, p_to)))
$$;

create or replace function naturecare_private.rebuild_custody() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from naturecare_private.custody_entries;
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note, source)
  select o.captain_id, coalesce(o.delivered_at, o.status_at, o.created_at), 'collection',
    naturecare_private.order_custody_value(o.owed_amount, o.items_total), naturecare_private.currency_label(), o.id,
    'تحصيل الطلب #' || o.order_no, 'backfill'
  from public.orders o
  where o.status = 'delivered' and o.captain_id is not null
    and naturecare_private.order_custody_value(o.owed_amount, o.items_total) <> 0;
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, payment_id, withdrawal_id, order_id, note, source)
  select p.captain_id, p.created_at, case p.kind when 'withdrawal' then 'pickup_payout' when 'wallet_fee' then 'wallet_delivery_fee' else 'admin_payment' end,
    -p.amount, naturecare_private.currency_label(), p.id, p.withdrawal_id, p.wallet_order_id, p.note, 'backfill'
  from public.captain_payments p;
  -- Peer events retain the immutable two-sided postings even when legacy restore rebuilds the base ledger.
  insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,note,source,peer_transfer_id,peer_request_id)
  select (v->>'captain_id')::uuid,e.occurred_at,v->>'kind',(v->>'amount')::numeric,t.currency,
    'تحويل عهدة بين الكباتن #'||t.transfer_no,'backfill',t.id,e.request_id
  from naturecare_private.peer_events e join naturecare_private.peer_transfers t on t.id=e.transfer_id
    cross join lateral jsonb_array_elements(coalesce(e.postings,'[]'))v
  where exists(select 1 from public.captains c where c.id=(v->>'captain_id')::uuid);
  select count(*) into n from naturecare_private.custody_entries;
  return n;
end $$;

create or replace view public.captain_balances with(security_invoker=true) as
select c.id captain_id,c.name,
 coalesce((select sum(coalesce(o.owed_amount,o.items_total)) from public.orders o where o.captain_id=c.id and o.status='delivered'),0) delivered_total,
 coalesce((select sum(o.delivery_fee) from public.orders o where o.captain_id=c.id and o.status='delivered' and o.order_source<>'personal_wallet'),0) + coalesce((select sum(p.amount) from public.captain_payments p where p.captain_id=c.id and p.kind='wallet_fee'),0) fees_total,
 coalesce((select count(*) from public.orders o where o.captain_id=c.id and o.status='delivered'),0) delivered_count,
 coalesce((select sum(p.amount) from public.captain_payments p where p.captain_id=c.id),0) paid_total,
 coalesce((select sum(coalesce(o.owed_amount,o.items_total)) from public.orders o where o.captain_id=c.id and o.status='delivered'),0)
 -coalesce((select sum(p.amount) from public.captain_payments p where p.captain_id=c.id),0)+public.captain_peer_cash_net(c.id) balance,
 coalesce((select sum(o.items_total) from public.orders o where o.captain_id=c.id and o.status='delivered'),0) sales_total,
 coalesce((select sum(o.list_total) from public.orders o where o.captain_id=c.id and o.status='delivered'),0) list_total,
 coalesce((select sum(o.items_total-o.list_total) from public.orders o where o.captain_id=c.id and o.status='delivered'),0) variance,
 public.captain_peer_cash_net(c.id) peer_net
from public.captains c;

revoke all on function naturecare_private.rebuild_custody(), naturecare_private.round_summary(uuid,timestamptz,timestamptz), naturecare_private.custody_title(text) from public,anon,authenticated;
notify pgrst,'reload schema';
