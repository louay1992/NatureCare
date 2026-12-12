-- A new console must never save a cash/product/voucher campaign as one point
-- against a pre-expansion backend that ignores unknown JSON fields.
begin;
create function public.admin_monthly_activity_save(p_config jsonb,p_prize_contract integer)
returns uuid language plpgsql security definer set search_path='' as $$
begin
 perform naturecare_private.monthly_activity_owner();
 if p_prize_contract is distinct from 1 then raise exception 'عقد جائزة النشاط غير مدعوم' using errcode='22023';end if;
 return public.admin_monthly_activity_save(p_config);
end $$;
revoke all on function public.admin_monthly_activity_save(jsonb,integer) from public,anon,service_role;
grant execute on function public.admin_monthly_activity_save(jsonb,integer) to authenticated;
notify pgrst,'reload schema';
commit;
