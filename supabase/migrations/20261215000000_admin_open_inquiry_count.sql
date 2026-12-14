-- Same eligibility and inner joins as admin_availability_inquiries('open').
create function public.admin_open_inquiry_count() returns bigint
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return (select count(*) from public.availability_inquiries i
    join public.products p on p.id=i.product_id
    join public.delivery_provinces v on v.id=i.province_id
    join public.marketer_memberships m on m.id=i.member_id
    join public.marketers mk on mk.id=m.marketer_id where i.status='open');
end $$;
revoke all on function public.admin_open_inquiry_count() from public, anon;
grant execute on function public.admin_open_inquiry_count() to authenticated;
