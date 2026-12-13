-- «قسائمي للفريق» after 20261214020600_supervisor_voucher (review NC355-20): a piece returned after the voucher ended goes
-- to her balance (svoucher_credit, kind returned_after_end) and was only subtracted from what the receipt calls used, so
-- used, remaining and released no longer added up to the voucher. The receipt now names that amount on its own line:
-- value = used net of every return + remaining + released at the end + returned to her after the end. The postings and
-- the ledger stay as they are.

create or replace function naturecare_private.supervisor_voucher_receipt_json(v naturecare_private.supervisor_vouchers) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.supervisor_voucher_public(v) - 'supervisor' || jsonb_build_object('member_id', v.member_id,
    'name', v.member_name, 'team_id', v.team_id, 'before', v.balance_before, 'after', v.balance_after,
    'released_at', v.released_at, 'released_amount', v.released_amount,
    'used', coalesce((select sum(e.amount) from naturecare_private.supervisor_voucher_events e where e.voucher_id = v.id and e.kind = 'used'), 0)
      - coalesce((select sum(e.amount) from naturecare_private.supervisor_voucher_events e where e.voucher_id = v.id
        and e.kind in ('cancelled', 'returned', 'returned_after_end')), 0),
    'returned_after_end', coalesce((select sum(e.amount) from naturecare_private.supervisor_voucher_events e
      where e.voucher_id = v.id and e.kind = 'returned_after_end'), 0),
    'returned_after_end_at', (select max(e.at) from naturecare_private.supervisor_voucher_events e
      where e.voucher_id = v.id and e.kind = 'returned_after_end'),
    'orders', coalesce((select jsonb_agg(distinct e.order_id) from naturecare_private.supervisor_voucher_events e
      where e.voucher_id = v.id and e.kind = 'used'), '[]'::jsonb))
$$;

-- Her log (review NC355-21): the totals cover every voucher, and the rows come a page at a time on (time, id), newest
-- first, so «عرض كل القسائم» reaches the oldest one. It stopped at the latest 100 before.
drop function public.supervisor_voucher_log(uuid);
create function public.supervisor_voucher_log(p_team uuid default null, p_before timestamptz default null,
  p_before_id uuid default null, p_limit integer default 30) returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (
    select v.* from naturecare_private.supervisor_vouchers v
    where v.supervisor_auth_id = public.current_business_auth_id() and (p_team is null or v.team_id = p_team)
  ), page as (
    select * from mine
    where p_before is null or created_at < p_before or (created_at = p_before and p_before_id is not null and id < p_before_id)
    order by created_at desc, id desc limit least(greatest(coalesce(p_limit, 30), 1), 100)
  )
  select jsonb_build_object(
    'value', coalesce((select sum(amount) from mine), 0), 'count', (select count(*) from mine),
    'highest', (select max(amount) from mine), 'latest', (select max(created_at) from mine),
    'active', coalesce((select sum(remaining) from mine where released_at is null and expires_at > clock_timestamp()), 0),
    'rows', coalesce((select jsonb_agg(naturecare_private.supervisor_voucher_receipt_json(x) order by x.created_at desc, x.id desc)
      from page x), '[]'::jsonb))
$$;
revoke all on function public.supervisor_voucher_log(uuid, timestamptz, uuid, integer) from public, anon;
grant execute on function public.supervisor_voucher_log(uuid, timestamptz, uuid, integer) to authenticated;
