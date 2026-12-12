-- Supabase security advisor on production (read 12 December 2026).
-- 1. public.norm_phone and public.status_ar ran with a role-mutable search path. Both use only pg_catalog built-ins,
--    so an empty search path changes nothing in their results (pg_catalog is always searched).
-- 2. public.trg_customer, the SECURITY DEFINER trigger function on orders, was executable by PUBLIC and so by anon.
--    A trigger function cannot be called directly, and firing a trigger does not check EXECUTE, so only the owner
--    keeps it. The trigger on orders is untouched.
-- Non-destructive: no table, row or trigger changes.
alter function public.norm_phone(text) set search_path = '';
alter function public.status_ar(text) set search_path = '';
revoke execute on function public.trg_customer() from public, anon, authenticated, service_role;
