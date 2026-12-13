-- «أهدافي» in the supervisor app (review NC355-13, decision 13): her own sale carries no marketer membership and no
-- supervision share, so the orders in which a person has a share missed it. The seller of the line is now one of the
-- people with a share, so her personal goals count her own sale while it waits, on delivery and back on a return, as
-- they count the orders of her team. Her team deputy has a share in the orders of the team too, so her expected profit
-- and her orders follow them, as her credited share already did. A marketer is still found through her membership.
create or replace function naturecare_private.goal_person_orders(p_user uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct i.order_id from public.order_items i join public.order_price_snapshots s on s.item_id = i.id
    left join public.marketer_memberships m on m.id = s.membership_id
  where m.auth_user_id = p_user or (s.membership_id is null and s.seller_auth_id = p_user)
    or s.supervisor_auth_id = p_user or s.team_deputy_auth_id = p_user or s.manager_auth_id = p_user or s.deputy_auth_id = p_user
$$;

revoke all on function naturecare_private.goal_person_orders(uuid) from public, anon, authenticated;
