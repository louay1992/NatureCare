-- The offers cost report belongs to the catalogue section, like the offers it reports on: a staff account
-- with catalogue read access may open it (it only reads), alongside full admins.
begin;
set local lock_timeout = '5s';

do $section$
begin
  if to_regclass('naturecare_private.console_rpc_access') is null then return; end if;
  insert into naturecare_private.console_rpc_access(rpc, section, write_required) values
    ('admin_offer_report', 'catalogue', false)
  on conflict do nothing;
end $section$;

notify pgrst, 'reload schema';
commit;
