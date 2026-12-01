-- Preserve the #95 cash/wallet fee distinction, partial-return totals, and peer custody together.
begin;
create or replace view public.captain_balances with (security_invoker = true) as
select c.id as captain_id, c.name,
  coalesce((select sum(coalesce(o.owed_amount, o.items_total)) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as delivered_total,
  coalesce((select sum(delivery_fee) from orders o where o.captain_id = c.id and o.status = 'delivered' and o.order_source <> 'personal_wallet'), 0) + coalesce((select sum(amount) from captain_payments p where p.captain_id=c.id and p.kind='wallet_fee'),0) as fees_total,
  coalesce((select count(*) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as delivered_count,
  coalesce((select sum(amount) from captain_payments p where p.captain_id = c.id and p.kind <> 'wallet_fee'), 0) as paid_total,
  coalesce((select sum(coalesce(o.owed_amount, o.items_total)) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0)
   - coalesce((select sum(amount) from captain_payments p where p.captain_id = c.id), 0) + public.captain_peer_cash_net(c.id) as balance,
  coalesce((select sum(items_total-wallet_refunded_total) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as sales_total,
  coalesce((select sum(list_total-case when o.order_source='personal_wallet' then coalesce((select sum(i.wallet_returned_qty*i.list_price) from public.order_items i where i.order_id=o.id),0) else 0 end) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as list_total,
  coalesce((select sum(items_total-wallet_refunded_total-list_total+case when o.order_source='personal_wallet' then coalesce((select sum(i.wallet_returned_qty*i.list_price) from public.order_items i where i.order_id=o.id),0) else 0 end) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as variance,
  public.captain_peer_cash_net(c.id) as peer_net,
  coalesce((select sum(amount) from captain_payments p where p.captain_id = c.id and p.kind = 'wallet_fee'), 0) as wallet_fees_total
from captains c;
notify pgrst,'reload schema';
commit;
