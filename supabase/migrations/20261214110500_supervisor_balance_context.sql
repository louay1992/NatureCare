-- The common cart has no team picker. Its default must be the primary team
-- returned by the sale contract, even when a second team's name sorts first.
-- Explicit team selection in the separate leadership purchase screen still
-- goes through personal_order_context(p_team), which checks ownership.
create function public.supervisor_personal_order_context() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.supervisor_sale_team();
begin
  return public.personal_order_context(t.id);
end $$;
revoke all on function public.supervisor_personal_order_context() from public, anon;
grant execute on function public.supervisor_personal_order_context() to authenticated;
