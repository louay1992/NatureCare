-- Upgrade-only bridge for a preview that already has the unmerged peer view.
-- On a fresh/main installation wallet_fees_total already exists, so this is inert.
begin;
do $$ begin
 if to_regclass('naturecare_private.peer_settings') is not null
 and exists(select 1 from information_schema.columns where table_schema='public' and table_name='captain_balances' and column_name='peer_net')
 and not exists(select 1 from information_schema.columns where table_schema='public' and table_name='captain_balances' and column_name='wallet_fees_total') then
  alter view public.captain_balances rename column peer_net to wallet_fees_total;
 end if;
end $$;
commit;
