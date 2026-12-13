-- Review finding NC355-15 on pull request #355: «مبيعاتي» paged on created_at alone, so two of her sales saved at the
-- same moment across a page boundary lost one. It now pages on (created_at, id), as the team orders list does.
drop function if exists public.supervisor_my_sales(timestamptz, integer);

create or replace function public.supervisor_my_sales(p_before timestamptz default null, p_before_id uuid default null,
  p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor();
begin
  if me is null or not exists (select 1 from public.sales_teams where supervisor_auth_id = me) then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status,
      'customer', o.customer_name, 'items_total', o.items_total, 'total', o.total, 'created_at', o.created_at,
      'team_id', o.origin_team_id, 'team', (select t.name from public.sales_teams t where t.id = o.origin_team_id),
      'profit', (select coalesce(sum(s.marketer_profit * (i.qty - i.wallet_returned_qty)), 0) from public.order_items i
        join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id),
      'credited', (select coalesce(sum(e.amount), 0) from naturecare_private.ledger_entries e
        where e.order_id = o.id and e.user_id = me and e.role = 'supervisor_sale')) order by o.created_at desc, o.id desc)
    from (select * from public.orders where seller_auth_id = me and seller_role = 'supervisor'
      and (p_before is null or (created_at, id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
      order by created_at desc, id desc
      limit least(greatest(coalesce(p_limit, 30), 1), 100)) o), '[]'::jsonb);
end $$;
revoke all on function public.supervisor_my_sales(timestamptz, uuid, integer) from public, anon;
grant execute on function public.supervisor_my_sales(timestamptz, uuid, integer) to authenticated;
