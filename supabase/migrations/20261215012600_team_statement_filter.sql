-- «كشفي» filters the whole personal ledger. Compute the running balance across both
-- directions before selecting the matching rows. The cursor may exclude newer ids
-- early because none of them contribute to an older row's balance.
create function public.supervisor_statement_page(p_direction text, p_limit integer default 50, p_before bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid;
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  entries jsonb;
  next_before bigint;
begin
  select min(s.me::text)::uuid into me from naturecare_private.supervisor_scope(null) s;
  if p_direction is null or p_direction not in ('all','in','out') then
    raise exception 'اختاري الكل أو الإضافات أو الخصومات';
  end if;
  with running as (
    select e.*, sum(e.amount) over (order by e.id) balance_after,
      case when e.amount > 0 then 'in' else 'out' end direction
    from naturecare_private.ledger_entries e
    where e.user_id = me and (p_before is null or e.id < p_before)
  ), matches as (
    select r.* from running r where p_direction = 'all' or r.direction = p_direction
    order by r.id desc limit (lim + 1)
  ), page as (
    select * from matches order by id desc limit lim
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'at', p.created_at, 'kind', p.kind, 'role', p.role,
      'section', naturecare_private.statement_section(p.role, p.kind), 'direction', p.direction,
      'amount', p.amount, 'balance_before', p.balance_after - p.amount, 'balance_after', p.balance_after,
      'order_id', p.order_id, 'order_no', o.order_no, 'ref_id', p.ref_id,
      'reference', coalesce('#' || o.order_no::text, 'قسيمة إلى ' || v.member_name, 'تحدٍّ: ' || c.title),
      'reason', p.reason) order by p.id desc), '[]'::jsonb),
    case when (select count(*) from matches) > lim then min(p.id) end
    into entries, next_before
  from page p left join public.orders o on o.id = p.order_id
    left join naturecare_private.supervisor_vouchers v on v.id = p.ref_id and p.kind like 'supervisor_voucher%'
    left join naturecare_private.team_challenges c on c.id = p.ref_id and p.kind like 'challenge%';
  return jsonb_build_object('balance', naturecare_private.ledger_balance(me), 'held', naturecare_private.supervisor_holds(me),
    'entries', entries, 'next_before', next_before,
    'withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'amount', w.amount, 'status', w.status,
        'requested_at', w.requested_at, 'decided_at', w.decided_at) order by w.requested_at desc)
      from (select * from naturecare_private.withdrawals x where x.user_id = me order by x.requested_at desc limit 20) w), '[]'::jsonb));
end $$;

-- Keep the existing RPC name, argument set, defaults and grants for installed clients.
-- A separate name avoids ambiguous defaults and overloading in PostgREST.
create or replace function public.supervisor_statement(p_limit integer default 50, p_before bigint default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.supervisor_statement_page('all', p_limit, p_before)
$$;
revoke all on function public.supervisor_statement_page(text, integer, bigint),
  public.supervisor_statement(integer, bigint) from public, anon;
grant execute on function public.supervisor_statement_page(text, integer, bigint),
  public.supervisor_statement(integer, bigint) to authenticated;
notify pgrst, 'reload schema';
