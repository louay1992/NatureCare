-- Shipping orders, part 4: the officer's app needs the name and tracking link of the company of his own shipping orders.
-- The administration sees every company; a captain only the companies of his shipping areas and orders. Its tracking link and who bears
-- a return loss by default are shown; fees and remittance days are not.
begin;

create function public.shipping_company_lookup() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'tracking_url', c.tracking_url, 'return_loss_bearer', c.return_loss_bearer) order by c.name), '[]'::jsonb)
  from public.shipping_companies c
  where public.is_admin()
    or exists(select 1 from public.delivery_areas a where a.shipping_company_id = c.id and a.captain_id = public.my_captain_id())
    or exists(select 1 from public.orders o where o.shipping_company_id = c.id and o.captain_id = public.my_captain_id())
$$;
revoke all on function public.shipping_company_lookup() from public, anon;
grant execute on function public.shipping_company_lookup() to authenticated;

notify pgrst, 'reload schema';
commit;
