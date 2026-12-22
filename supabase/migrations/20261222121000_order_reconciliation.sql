-- One order across the roles (docs/customer-app-plan.ar.md, phase 4; study A13, A17 and A27): the console reads, side by
-- side, what the customer paid and got back, the fees, what the captain collected and owes, the pieces kept and
-- returned, and each share as earned, reversed and net. `balanced` says whether they agree with each other:
--   - the customer's net is what the captain owes plus the fees (a delivery order collected in cash);
--   - each share's net is the pieces kept times that role's unit share fixed on the order's price snapshot.
-- It only reads. To undo: drop the function. No begin/commit: the chain test runs every migration after 20261222100000
-- in one transaction, and the apply wraps each in one.

create function public.admin_order_reconciliation(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; pieces jsonb; shares jsonb; points jsonb; collected numeric; given_back numeric;
  fees numeric; balanced boolean; sold boolean; paid numeric;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order;
  if o.id is null then raise exception 'ORDER' using errcode = '22023', detail = 'الطلب غير موجود.'; end if;
  -- Nothing is paid, sold or earned before the delivery: a cancelled or open order reads zero.
  sold := o.status in ('delivered','returned');
  paid := case when sold then o.total else 0 end;

  select pg_catalog.jsonb_build_object('sold', coalesce(sum(i.qty) filter (where sold), 0)::integer,
      'returned', coalesce(sum(i.wallet_returned_qty) filter (where sold), 0)::integer,
      'kept', coalesce(sum(i.qty - coalesce(i.wallet_returned_qty, 0)) filter (where sold), 0)::integer)
    into pieces from public.order_items i where i.order_id = o.id;

  -- The seller's points: earned on the delivery as the order's lines fixed them, what the lot still holds, and what
  -- the pieces kept should hold.
  select pg_catalog.jsonb_build_object('earned', e.earned, 'reversed', e.earned - k.kept, 'kept', k.kept, 'due', e.due)
    into points
    from (select coalesce(sum(i.qty * c.marketer_points) filter (where lot.order_id is not null), 0)::integer earned,
        coalesce(sum((i.qty - coalesce(i.wallet_returned_qty, 0)) * c.marketer_points)
          filter (where sold and o.membership_id is not null), 0)::integer due
      from public.order_items i join public.order_item_capital c on c.item_id = i.id
      left join lateral (select l.order_id from naturecare_private.marketer_point_lots l where l.order_id = o.id limit 1) lot on true
      where i.order_id = o.id) e
    cross join (select coalesce(sum(l.earned) filter (where l.reversed_at is null), 0)::integer kept
      from naturecare_private.marketer_point_lots l where l.order_id = o.id) k;

  select coalesce(sum(e.amount) filter (where e.kind = 'collection'), 0),
      -coalesce(sum(e.amount) filter (where e.kind in ('collection_adjust','collection_reversal')), 0)
    into collected, given_back from naturecare_private.custody_entries e where e.order_id = o.id;

  -- Each role's share as the ledger holds it, and as the snapshot says it should be for the pieces kept.
  with ledger as (
    select l.role, l.user_id, count(*)::integer entries,
      coalesce(sum(l.amount) filter (where l.kind = 'order_profit'), 0) earned,
      -coalesce(sum(l.amount) filter (where l.kind = 'order_return'), 0) reversed
    from naturecare_private.ledger_entries l where l.order_id = o.id and l.kind in ('order_profit','order_return')
    group by l.role, l.user_id
  ), due as (
    select r.role, r.who, sum(case when sold then (i.qty - coalesce(i.wallet_returned_qty, 0)) * r.unit else 0 end) amount
    from public.order_items i join public.order_price_snapshots s on s.item_id = i.id
    left join public.marketer_memberships m on m.id = s.membership_id
    cross join lateral (values
      (case when s.seller_role = 'supervisor' then 'supervisor_sale' else 'marketer' end,
        coalesce(m.auth_user_id, s.seller_auth_id), s.marketer_profit),
      ('supervisor', s.supervisor_auth_id, coalesce(s.supervisor_net_share, s.marketer_price - s.admin_price)),
      ('team_deputy', s.team_deputy_auth_id, s.team_deputy_share),
      ('manager', s.manager_auth_id, s.manager_share), ('deputy', s.deputy_auth_id, s.deputy_share)) r(role, who, unit)
    where i.order_id = o.id and r.who is not null and coalesce(r.unit, 0) <> 0 group by r.role, r.who
  ), side as (
    select coalesce(l.role, d.role) role, coalesce(l.user_id, d.who) user_id, coalesce(l.entries, 0) entries,
      coalesce(l.earned, 0) earned, coalesce(l.reversed, 0) reversed, coalesce(d.amount, 0) due
    from ledger l full join due d on d.role = l.role and d.who = l.user_id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('role', role, 'user', user_id, 'entries', entries,
      'earned', earned, 'reversed', reversed, 'net', earned - reversed, 'due', due)
      order by pg_catalog.array_position(array['marketer','supervisor_sale','supervisor','team_deputy','manager','deputy'], role),
        role, user_id), '[]'::jsonb),
    coalesce(bool_and(earned - reversed = due), true)
    into shares, balanced from side where earned <> 0 or reversed <> 0 or due <> 0;

  fees := o.delivery_fee;
  balanced := balanced and (points ->> 'kept')::integer = (points ->> 'due')::integer
    and (not sold or o.fulfillment_type = 'shipping' or o.payment_method <> 'cash'
      or paid - coalesce(o.wallet_refunded_total, 0) = coalesce(o.owed_amount, 0) + fees);

  return pg_catalog.jsonb_build_object('order_no', o.order_no, 'status', o.status, 'channel', o.entry_channel,
    'customer', pg_catalog.jsonb_build_object('paid', paid, 'returned', coalesce(o.wallet_refunded_total, 0),
      'net', paid - coalesce(o.wallet_refunded_total, 0)),
    'points', points,
    'fees', pg_catalog.jsonb_build_object('area', o.delivery_fee - o.door_fee, 'door', o.door_fee, 'total', fees),
    'captain', pg_catalog.jsonb_build_object('collected', collected, 'returned', given_back, 'owes', coalesce(o.owed_amount, 0)),
    'pieces', pieces,
    'shares', shares, 'balanced', balanced);
end $$;

revoke all on function public.admin_order_reconciliation(uuid) from public, anon, authenticated;
grant execute on function public.admin_order_reconciliation(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
