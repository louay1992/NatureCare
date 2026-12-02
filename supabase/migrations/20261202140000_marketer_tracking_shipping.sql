-- The marketer's home card «متابعة طلبك» follows a shipping order by its own stages (confirmation with the customer, the
-- company, on the road, arrived, delivered or back), not by the delivery steps. The snapshot gains the shipping stage
-- (null for a delivery order); everything else in it is unchanged. Older apps ignore the new key.
begin;

create or replace function naturecare_private.marketer_tracking_snapshot(p_user uuid, p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status,
    'revision', o.tracking_revision, 'updated_at', coalesce(o.tracking_updated_at,o.status_at,o.created_at),
    'started', o.status in ('in_delivery','delivered') or exists (
      select 1 from public.order_events e where e.order_id = o.id and e.status in ('in_delivery','delivered')),
    'profit', case when o.status = 'delivered' then coalesce(earned.amount, case when quoted.amount = 0 then 0 end) else quoted.amount end,
    'status_note', case when o.status = 'other' then nullif(left(btrim(o.captain_note),600),'') end,
    'profit_recorded', o.status = 'delivered' and (earned.amount is not null or quoted.amount = 0),
    'shipping_stage', case when o.fulfillment_type = 'shipping' then o.shipping_stage end)
  from public.orders o join public.marketer_memberships m on m.id = o.membership_id
    join public.sales_teams t on t.id = m.team_id
    cross join lateral (select coalesce(sum(i.qty * s.marketer_profit),0) amount
      from public.order_items i join public.order_price_snapshots s on s.item_id = i.id
      where i.order_id = o.id and s.membership_id = m.id) quoted
    cross join lateral (select sum(l.amount) amount from naturecare_private.ledger_entries l
      where l.order_id = o.id and l.user_id = p_user and l.role = 'marketer'
        and l.kind in ('order_profit','order_return')) earned
  where o.id = p_order and m.auth_user_id = p_user and m.status = 'approved' and t.active
$$;
revoke all on function naturecare_private.marketer_tracking_snapshot(uuid, uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
