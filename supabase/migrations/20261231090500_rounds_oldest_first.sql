-- The closed rounds that wait for a review come oldest first (the owner's decision, 28 December 2026), as the captains'
-- questions do, so that whoever opens them begins with the longest wait. The other two tabs are a history and stay newest first.
--
-- Only the order changes, and the answer says it in «oldest_first»: a console writes «الأقدم أولًا» from that word alone, never of
-- a server that does not sort this way. The arguments, the rights, the fifty rows of a page and the count are those of before.
-- Two rounds of one moment stand by their id, so that a page never repeats a row of the one before it.
--
-- To go back: run the text of admin_rounds in 20261201000000_captain_operations_34.sql again with «create or replace».
create or replace function public.admin_rounds(p_captain uuid default null, p_status text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_oldest boolean := p_status is not distinct from 'submitted';
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('rows', coalesce((select jsonb_agg((to_jsonb(r) - 'request_id') || jsonb_build_object('captain', c.name,
      'paid_since', (select coalesce(-sum(amount), 0) from naturecare_private.custody_entries e where e.captain_id = r.captain_id
        and e.kind = 'admin_payment' and e.at >= r.period_to),
      'custody_now', naturecare_private.custody_balance(r.captain_id))
      order by case when v_oldest then r.created_at end, case when not v_oldest then r.created_at end desc, r.id)
    from (select * from naturecare_private.captain_rounds where (p_captain is null or captain_id = p_captain)
      and (p_status = 'all' or status = p_status)
      order by case when v_oldest then created_at end, case when not v_oldest then created_at end desc, id
      offset greatest(coalesce(p_offset, 0), 0) limit 50) r
    join public.captains c on c.id = r.captain_id), '[]'::jsonb),
    'oldest_first', v_oldest,
    'open', (select count(*) from naturecare_private.captain_rounds where status = 'submitted'));
end $$;
