-- 20261205150000 dropped the carrier settlement functions; 20261206060000 then registered their names in the console's
-- shipping section (write). The registry grants the section predicate on /rpc/<name>, so these two rows would hand
-- that grant to any later function of either name. Remove them, and only while no such function exists.
-- Like the other registry migrations, skip a database without the registry (the release rehearsals).
do $$
begin
  if to_regclass('naturecare_private.console_rpc_access') is null then return; end if;
  delete from naturecare_private.console_rpc_access a
   where a.rpc in ('admin_record_carrier_settlement', 'admin_write_off_shipping_order')
     and not exists (
       select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = a.rpc);
end $$;
