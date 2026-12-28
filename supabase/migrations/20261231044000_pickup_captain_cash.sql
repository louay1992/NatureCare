-- The captain's cash before a pickup is assigned to him (idea I13). The form lists names only, and the server refuses at
-- the marketer's door (deliver_pickup) when his custody is below the full amount: after she was promised her money.
--
-- admin_pickup_cash(request) answers for every captain who may be assigned: his custody now (custody_balance, the figure
-- deliver_pickup checks), what a cash transfer to another captain holds of it (peer_payment_guard refuses to pay from that),
-- the full amounts of the pickups already with him, and whether he covers this one with all of them. It also marks the
-- assigned pickups that became short: there each is weighed with those assigned before it only, though he may hand them
-- over in any order. It warns and blocks nothing: custody can still rise before the visit. This function gives the figures
-- only to an account that may open the finance section; another account with the pickups section gets the state alone.
--
-- To go back (no other function and no data changes):
--   drop function public.admin_pickup_cash(uuid);
--   delete from naturecare_private.console_rpc_access where rpc = 'admin_pickup_cash';

create function public.admin_pickup_cash(p_request uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w naturecare_private.withdrawals; figures boolean := public.console_can_access('finance', false);
begin
  if not public.is_admin() then raise sqlstate 'PT403' using message = 'لا صلاحية لقراءة طلبات القبض'; end if;
  if p_request is not null then
    select * into w from naturecare_private.withdrawals x where x.id = p_request;
    if w.id is null then raise sqlstate 'PT400' using message = 'طلب القبض غير موجود'; end if;
    if w.status <> 'pending' then raise sqlstate 'PT409' using message = 'تمت معالجة طلب القبض'; end if;
  end if;
  return (with waiting as materialized (
      select x.id, x.request_no, x.captain_id, x.amount, sum(x.amount) over (partition by x.captain_id order by x.assigned_at nulls first, x.requested_at, x.id) upto
      from naturecare_private.withdrawals x where x.status = 'pending' and x.captain_id is not null
    ), held as materialized (
      select c.id, c.name, c.active and exists (select from public.warehouses h where h.id = c.warehouse_id) assignable, naturecare_private.custody_balance(c.id) custody,
        naturecare_private.peer_reserved(c.id) reserved
      from public.captains c where c.active or exists (select from waiting q where q.captain_id = c.id)
    ), rated as (
      select h.id, h.name, h.custody, h.reserved, q.promised, q.n, h.custody - h.reserved - q.promised free,
        case when w.id is null then case when h.custody - h.reserved >= q.promised then 'enough' else 'short' end
          when h.custody - h.reserved - q.promised >= w.amount then 'enough' when h.custody - h.reserved >= w.amount then 'promised' else 'short' end state
      from held h cross join lateral (select coalesce(sum(x.amount), 0) promised, count(*) n from waiting x where x.captain_id = h.id and x.id is distinct from w.id) q
      where h.assignable
    )
    select jsonb_build_object('figures', figures,
      'request', case when w.id is not null then jsonb_build_object('id', w.id, 'request_no', w.request_no, 'amount', w.amount, 'fee', w.fee, 'captain_id', w.captain_id) end,
      'captains', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'state', r.state, 'promised_count', r.n)
          || case when figures then jsonb_build_object('custody', r.custody, 'promised', r.promised, 'free', r.free, 'missing', greatest(coalesce(w.amount, 0) - r.free, 0))
            || case when r.reserved > 0 then jsonb_build_object('reserved', r.reserved) else '{}'::jsonb end else '{}'::jsonb end
        order by array_position(array['enough', 'promised', 'short'], r.state), r.name, r.id) from rated r), '[]'::jsonb),
      'assigned', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'request_no', q.request_no, 'captain_id', q.captain_id,
          'state', case when h.custody - h.reserved >= q.upto then 'enough' when h.custody - h.reserved >= q.amount then 'promised' else 'short' end) order by q.captain_id, q.upto, q.id)
        from waiting q join held h on h.id = q.captain_id), '[]'::jsonb)));
end $$;

revoke all on function public.admin_pickup_cash(uuid) from public, anon;
grant execute on function public.admin_pickup_cash(uuid) to authenticated;
insert into naturecare_private.console_rpc_access(rpc, section, write_required) values ('admin_pickup_cash', 'pickups', false);
notify pgrst, 'reload schema';
