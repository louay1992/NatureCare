-- «كشفي» for the supervisor (brief §6, tests/supervisor-statement.test.cjs): one statement of everything that came into and
-- went out of her balance, newest first, each entry with its section, its reference (order, voucher, challenge), its reason,
-- its time and her balance before and after it; with what is held from her balance now and her latest withdrawals.
-- Read only: it gives her no payout right of another role.

create or replace function naturecare_private.statement_section(p_role text, p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_role = 'supervisor' and p_kind in ('order_profit', 'exchange_profit', 'order_return') then 'supervision'
    when p_role = 'supervisor_sale' then 'own_sale'
    when p_kind like 'personal_order%' then 'purchase'
    when p_kind like 'supervisor_voucher%' then 'voucher'
    when p_kind like 'challenge%' then 'challenge'
    when p_kind like 'team_reward%' then 'reward'
    when p_kind like 'ad_campaign%' then 'ads'
    when p_kind like 'withdrawal%' then 'withdrawal'
    when p_kind in ('admin_reward', 'admin_deduction') then 'admin'
    else 'other' end
$$;

create or replace function public.supervisor_statement(p_limit integer default 50, p_before bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid; lim integer := least(greatest(coalesce(p_limit, 50), 1), 200); rows jsonb; last_id bigint;
begin
  select min(s.me::text)::uuid into me from naturecare_private.supervisor_scope(null) s;
  with running as (
    select e.*, sum(e.amount) over (order by e.id) balance_after
    from naturecare_private.ledger_entries e where e.user_id = me
  ), page as (
    select * from running r where p_before is null or r.id < p_before order by r.id desc limit lim
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'at', p.created_at, 'kind', p.kind, 'role', p.role,
      'section', naturecare_private.statement_section(p.role, p.kind), 'direction', case when p.amount > 0 then 'in' else 'out' end,
      'amount', p.amount, 'balance_before', p.balance_after - p.amount, 'balance_after', p.balance_after,
      'order_id', p.order_id, 'order_no', o.order_no, 'ref_id', p.ref_id,
      'reference', coalesce('#' || o.order_no::text, 'قسيمة إلى ' || v.member_name, 'تحدٍّ: ' || c.title),
      'reason', p.reason) order by p.id desc), '[]'::jsonb), min(p.id)
    into rows, last_id
  from page p left join public.orders o on o.id = p.order_id
    left join naturecare_private.supervisor_vouchers v on v.id = p.ref_id and p.kind like 'supervisor_voucher%'
    left join naturecare_private.team_challenges c on c.id = p.ref_id and p.kind like 'challenge%';
  return jsonb_build_object('balance', naturecare_private.ledger_balance(me), 'held', naturecare_private.supervisor_holds(me),
    'entries', rows,
    'next_before', case when exists (select 1 from naturecare_private.ledger_entries e where e.user_id = me and e.id < last_id)
      then last_id end,
    'withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'amount', w.amount, 'status', w.status,
        'requested_at', w.requested_at, 'decided_at', w.decided_at) order by w.requested_at desc)
      from (select * from naturecare_private.withdrawals x where x.user_id = me order by x.requested_at desc limit 20) w), '[]'::jsonb));
end $$;

revoke all on function naturecare_private.statement_section(text, text) from public, anon, authenticated;
revoke all on function public.supervisor_statement(integer, bigint) from public, anon;
grant execute on function public.supervisor_statement(integer, bigint) to authenticated;
notify pgrst, 'reload schema';
