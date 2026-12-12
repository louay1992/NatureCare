-- Complete the user statement's reference to company-funded reward delivery after the reward migrations.
begin;
set local lock_timeout = '5s';

create or replace function naturecare_private.financial_rows(p_user uuid, p_captain uuid, p_legacy uuid, p_currency text)
returns table (
 book text, entry_key text, at timestamptz, kind text, source_kind text, amount numeric, currency text,
 role text, order_id uuid, ref_id uuid, reason text, actor uuid, detail jsonb, recorded_balance numeric
)
language sql stable set search_path = '' as $$
 select 'wallet', 'l' || lpad(l.id::text,20,'0'), l.created_at,
  case when l.kind = 'admin_reward' and l.dedupe_key like 'marketer-redemption:%' then 'points_cash'
       when l.kind = 'admin_reward' and l.dedupe_key like 'goal-voucher:%' then 'voucher_cash'
       when l.kind in ('withdrawal','withdrawal_release') and l.dedupe_key like 'pickup-edit:%' then 'withdrawal_edit'
       else l.kind end,
  l.kind, l.amount, p_currency, l.role, l.order_id, l.ref_id, l.reason, l.actor,
  case when w.id is not null then jsonb_build_object('request_no', w.request_no, 'status', w.status)
       when po.order_id is not null then jsonb_build_object('status', po.state) end,
  sum(l.amount) over (order by l.id rows unbounded preceding)
 from naturecare_private.ledger_entries l
 left join naturecare_private.withdrawals w on w.id = l.ref_id and w.user_id = p_user
   and l.kind in ('withdrawal','withdrawal_release')
 left join naturecare_private.personal_orders po on po.order_id = l.order_id and po.buyer_id = p_user
   and l.kind in ('personal_order_hold','personal_order_release','personal_order_refund')
 where l.user_id = p_user

 union all
 -- The request reduces available funds when reserved. Paying it is a separate event with zero further debit.
 select 'wallet', 'w' || w.id::text, w.decided_at, 'withdrawal_paid', 'withdrawal_paid', 0, p_currency,
  null, null, w.id, w.note, w.decided_by,
  jsonb_build_object('request_no',w.request_no,'gross',w.amount,'fee',w.fee,'net',w.amount-w.fee), null
 from naturecare_private.withdrawals w
 where w.user_id = p_user and w.status = 'paid' and w.decided_at is not null

 union all
 select 'wallet', 'p' || po.order_id::text, o.delivered_at, 'personal_order_paid', 'personal_order_paid', 0,
  p_currency, po.buyer_role, po.order_id, po.order_id, null, null, jsonb_build_object('gross',po.amount), null
 from naturecare_private.personal_orders po join public.orders o on o.id = po.order_id
 where po.buyer_id = p_user and po.state in ('paid','partially_refunded','refunded') and o.delivered_at is not null

 union all
 select 'investment', 'i' || lpad(i.seq::text,20,'0'), i.created_at, i.kind, i.kind,
  i.amount, i.currency, i.role, null, i.ref_id, i.reason, i.actor,
  jsonb_build_object('reference_type',i.ref_type,'entry_id',i.id,'link_id',i.link_id), i.balance_after
 from naturecare_private.invest_entries i where i.user_id = p_user

 union all
 select 'custody', 'c' || lpad(c.seq::text,20,'0'), c.at, c.kind, c.kind,
  c.amount, c.currency, 'captain', c.order_id, coalesce(c.withdrawal_id,c.payment_id,c.peer_transfer_id,c.invest_deposit_id,c.reward_claim_id),
  c.note, null, jsonb_build_object('scope',c.scope,'source',c.source,'reward_claim_id',c.reward_claim_id), null
 from naturecare_private.custody_entries c where c.captain_id = p_captain

 union all
 -- Cash receipts from carriers concern the captain, but the company's custody was posted at delivery.
 select 'custody', 'h' || p.id::text || e.suffix, e.at, e.kind, e.kind, 0, p_currency,
  'captain', null, p.id, e.note, null,
  jsonb_build_object('carrier',s.name,'ref',p.payment_no,'gross',p.gross_amount,'fee',p.fees_total,
    'net',p.received_amount,'received_on',p.received_on), null
 from public.captain_carrier_payments p join public.shipping_companies s on s.id = p.company_id
 cross join lateral (values
  ('in',p.created_at,'carrier_receipt',p.note),('void',p.voided_at,'carrier_receipt_void',p.void_reason)
 ) e(suffix,at,kind,note) where p.captain_id = p_captain and e.at is not null

 union all
 select 'incentives', 'n' || lpad(l.entry_no::text,20,'0'), l.created_at, 'incentive_' || l.kind, l.kind,
  case when l.kind = 'payout' then -l.amount else l.amount end, l.currency, 'captain', null, l.statement_id,
  l.note, l.actor_id, jsonb_build_object('month',l.month,'paid_on',l.paid_on,'ref',l.reference), null
 from naturecare_private.captain_incentive_ledger l where l.captain_id = p_captain

 union all
 select 'legacy', 'r' || p.order_id::text, coalesce(p.delivered_at,o.status_at,o.created_at),
  'legacy_profit','legacy_profit',p.profit,p_currency,'marketer',p.order_id,p.order_id,null,null,
  jsonb_build_object('source','reconstructed'),null
 from public.order_profits p join public.orders o on o.id = p.order_id
 where p.marketer_id = p_legacy and p.status = 'delivered' and p.profit <> 0

 union all
 select 'legacy', 'm' || p.id::text, p.created_at, 'legacy_payment','legacy_payment',
  -p.amount,p_currency,'marketer',null,p.id,p.note,null,null,null
 from public.marketer_payments p where p.marketer_id = p_legacy
$$;
revoke all on function naturecare_private.financial_rows(uuid,uuid,uuid,text) from public, anon, authenticated;

commit;
